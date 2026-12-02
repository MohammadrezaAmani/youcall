import {cp, mkdir, rm, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';

// A fresh URL for the HTML AND every relative asset on each commit.
export async function buildPages({source='docs', output='_site', sha=process.env.GITHUB_SHA}={}) {
  if (!/^[a-f0-9]{40}$/.test(sha || '')) throw new Error('Expected a full Git commit SHA');
  const src=resolve(source), out=resolve(output);
  if (out===src || src.startsWith(out+'/') || out.startsWith(src+'/')) throw new Error('Source and output must be separate');
  // Refuse to overwrite arbitrary directories; the generated directory is always _site.
  if (!out.endsWith('/_site')) throw new Error('Output must be an _site directory');
  const release=`releases/${sha}/`;
  await rm(out,{recursive:true,force:true});
  await mkdir(join(out,'releases'),{recursive:true});
  await cp(src,join(out,release),{recursive:true});
  const launcher=`const target = new URL(${JSON.stringify('./'+release)}, location.href);\ntarget.hash = location.hash;\nlocation.replace(target.href);\n`;
  await writeFile(join(out,`launch-${sha}.js`),launcher);
  await writeFile(join(out,'index.html'),`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'"><title>گپ مستقیم</title><script defer src="./launch-${sha}.js"></script></head><body><p>در حال باز کردن آخرین نسخه منتشرشده…</p><p><a href="./${release}">باز کردن نسخه جدید</a> (برای لینک دعوت، JavaScript باید فعال باشد.)</p></body></html>\n`);
  await writeFile(join(out,'release.json'),JSON.stringify({sha,path:release})+'\n');
  await writeFile(join(out,'.nojekyll'),'');
  return release;
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const release=await buildPages({sha:process.argv[2]||process.env.GITHUB_SHA});
  console.log(`Published path: ${release}`);
}
