import asyncio
import json
import os
import re
import ssl
from aiohttp import web, WSMsgType

ROOM = re.compile(r'^[a-f0-9]{64}$')
B64 = re.compile(r'^[A-Za-z0-9_-]+$')
MAX_ROOMS = 100
rooms = {}

async def health(request):
    return web.json_response({'status': 'ok', 'mode': 'signaling-only'})

async def signaling(request):
    room = request.query.get('room', '')
    if not ROOM.fullmatch(room):
        raise web.HTTPBadRequest(text='invalid room')
    if room not in rooms and len(rooms) >= MAX_ROOMS:
        raise web.HTTPServiceUnavailable()
    if len(rooms.get(room, [])) >= 2:
        raise web.HTTPConflict(text='room full')
    ws = web.WebSocketResponse(heartbeat=25, max_msg_size=65536, compress=False)
    peers = rooms.setdefault(room, [])
    peers.append(ws)  # reserve before awaiting upgrade
    try:
        await ws.prepare(request)
        if len(peers) == 1:
            await ws.send_json({'type': 'waiting'})
        elif all(p.prepared and not p.closed for p in peers):
            await peers[1].send_json({'type': 'ready', 'role': 'answer'})
            await peers[0].send_json({'type': 'ready', 'role': 'offer'})
        else:
            await ws.close(code=1013, message=b'retry')
            return ws
        async with asyncio.timeout(300):
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    if msg.type == WSMsgType.BINARY:
                        await ws.close(code=1003)
                    continue
                try:
                    packet = json.loads(msg.data)
                    assert isinstance(packet, dict) and set(packet) == {'type', 'iv', 'box'}
                    assert packet['type'] == 'signal'
                    assert isinstance(packet['iv'], str) and len(packet['iv']) == 16 and B64.fullmatch(packet['iv'])
                    assert isinstance(packet['box'], str) and 23 <= len(packet['box']) <= 60000 and B64.fullmatch(packet['box'])
                except (ValueError, AssertionError, TypeError):
                    await ws.close(code=1008, message=b'signaling envelope only')
                    break
                for peer in list(peers):
                    if peer is not ws and not peer.closed:
                        await peer.send_json(packet)
    except (TimeoutError, ConnectionError):
        pass
    finally:
        if ws in peers:
            peers.remove(ws)
        if not peers and rooms.get(room) is peers:
            rooms.pop(room, None)
        # Do not let a third peer inherit an existing negotiation.
        for peer in list(peers):
            if not peer.closed:
                await peer.close(code=1000, message=b'peer departed')
        await ws.close()
    return ws

def make_app():
    app = web.Application(client_max_size=65536)
    app.router.add_get('/health', health)
    app.router.add_get('/ws', signaling)
    return app

if __name__ == '__main__':
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(os.environ['TLS_CERT'], os.environ['TLS_KEY'])
    web.run_app(make_app(), host='0.0.0.0', port=8443, ssl_context=context, access_log=None, print=None)
