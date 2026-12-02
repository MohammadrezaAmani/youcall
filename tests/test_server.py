import sys
import unittest
from pathlib import Path
from aiohttp.test_utils import AioHTTPTestCase
from aiohttp import WSMsgType
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server'))
from app import make_app

class ServerTests(AioHTTPTestCase):
    async def get_application(self):
        return make_app()
    async def test_signaling_and_reject_chat(self):
        path='/ws?room='+'a'*64
        a=await self.client.ws_connect(path)
        self.assertEqual((await a.receive_json())['type'],'waiting')
        b=await self.client.ws_connect(path)
        self.assertEqual((await b.receive_json())['role'],'answer')
        self.assertEqual((await a.receive_json())['role'],'offer')
        p={'type':'signal','iv':'A'*16,'box':'B'*30}
        await a.send_json(p)
        self.assertEqual(await b.receive_json(),p)
        resp=await self.client.get(path)
        self.assertEqual(resp.status,409)
        await a.send_json({'type':'chat','text':'hello'})
        self.assertEqual((await a.receive()).type,WSMsgType.CLOSE)
        await b.close()
if __name__=='__main__': unittest.main()
