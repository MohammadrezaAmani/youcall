"""Local integration test: real Chromium WebRTC, mock WSS rendezvous (not Cloudflare runtime)."""
import asyncio, json, ssl, subprocess, tempfile, uuid, shutil
from pathlib import Path
from aiohttp import web
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parents[1]
async def main():
    with tempfile.TemporaryDirectory() as d:
        key,cert=Path(d)/'key.pem',Path(d)/'cert.pem'
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-keyout',str(key),'-out',str(cert),'-days','1','-subj','/CN=localhost'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);tls.load_cert_chain(cert,key)
        rooms={}; counters={'frames':0,'closed':0}; frames=[]
        async def socket(request):
            peers=rooms.setdefault(request.match_info['room'],[])
            if len(peers)>=2:return web.Response(status=409)
            ws=web.WebSocketResponse();await ws.prepare(request);peers.append(ws)
            if len(peers)==1:await ws.send_json({'t':'waiting'})
            else:
                session=str(uuid.uuid4())
                for i,p in enumerate(peers):await p.send_json({'t':'ready','role':i,'session':session})
            try:
                async for msg in ws:
                    p=json.loads(msg.data);assert set(p)=={'t','iv','data'} and p['t']=='signal'
                    counters['frames']+=1;frames.append(msg.data)
                    for other in list(peers):
                        if other is not ws and not other.closed:await other.send_str(msg.data)
            finally:
                peers.remove(ws);counters['closed']+=1
                for other in list(peers):
                    if not other.closed:await other.send_json({'t':'left'})
            return ws
        app=web.Application();app.router.add_get('/room/{room}',socket);app.router.add_static('/',ROOT/'docs',show_index=False)
        runner=web.AppRunner(app);await runner.setup();site=web.TCPSite(runner,'127.0.0.1',0,ssl_context=tls);await site.start();port=site._server.sockets[0].getsockname()[1];base=f'https://127.0.0.1:{port}'
        try:
            async with async_playwright() as pw:
                browser=await pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--ignore-certificate-errors','--disable-features=WebRtcHideLocalIpsWithMdns'])
                a=await browser.new_page(ignore_https_errors=True,viewport={'width':390,'height':844});b=await browser.new_page(ignore_https_errors=True,viewport={'width':390,'height':844})
                for page in [a,b]:page.on('pageerror',lambda e: print('PAGE ERROR',e))
                await a.goto(base+'/index.html');await a.locator('#endpoint').fill(base);await a.locator('#create').click();await a.locator('#inviteBox').wait_for();link=await a.locator('#invite').input_value();await b.goto(link);await b.locator('#join').click()
                try:
                    for page in [a,b]:await page.wait_for_function("!document.getElementById('send').disabled",timeout=50000)
                except Exception:
                    for page in [a,b]:print(await page.locator('#status').inner_text(),await page.locator('#error').inner_text(),await page.locator('#route').inner_text())
                    raise
                for _ in range(100):
                    if counters['closed']==2:break
                    await asyncio.sleep(.05)
                assert counters['closed']==2,counters
                initial=counters['frames']
                for sender,receiver,word in [(a,b,'سلام از گوشی اول 🔒'),(b,a,'پاسخ گوشی دوم')]:
                    await sender.locator('#message').fill(word);await sender.locator('#send').click();await receiver.locator('.bubble').filter(has_text=word).wait_for();await sender.wait_for_function("Array.from(document.querySelectorAll('.mine .meta')).some(x=>x.textContent.includes('✓✓'))")
                assert counters['frames']==initial and not any('سلام' in f for f in frames)
                print(f'PASS: bidirectional real WebRTC, receipts, both WSS closed; signaling frames={initial}; no signaling during chat')
                await browser.close()
        finally:await runner.cleanup()
if __name__=='__main__':asyncio.run(main())
