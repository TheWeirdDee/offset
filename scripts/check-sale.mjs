// Drives the sale screens with a made-up wallet and made-up Solana answers, so nothing can be sold or spent.
// Usage: npm run build && npm start -- -p 3199, then in another terminal: npm run check:sale
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { AccountRole, address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash } from '@solana/kit'
let wrong = 0
const check = (what, ok) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) wrong++ }
const W='7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', H=process.env.SITE || 'http://localhost:3199'
// Browser mocks below cannot detect a deleted server route. Exercise its input
// boundary first, without constructing, signing or sending a real transaction.
const invalidBuild = await fetch(H + '/api/swap/build', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
check('real sale-build endpoint exists and validates input', invalidBuild.status === 400 && (await invalidBuild.json()).code === 'INPUT')
const ex=JSON.parse(readFileSync('src/lib/example.json','utf8')); const imp={version:2,address:W,importedAt:1796880000,...ex,earliest:1,truncated:false,unread:0,fromCoinGecko:0,drops:0,coingecko:'ok',limits:[]}
const M={WIF:'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',JUP:'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'}
imp.facts.push({ signature:'qa-order-deposit', slot:1000, time:1796000000, accounts:[], decimals:{[M.WIF]:6}, what:{kind:'transfer_in',asset:{mint:M.WIF,raw:{$n:'1'}},fee:{$n:'0'}} })
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:Number(process.env.SALE_WIDTH)||1280,height:900}}); p.on('pageerror',e=>console.log('PAGEERR',e.message))
let mode='refuse', built=null, sends=0, answer='pending'
let lastTx=''
const J=(r,o,s=200)=>r.fulfill({status:s,contentType:'application/json',body:JSON.stringify(o)})
await p.route('**/api/fx', r => J(r, { rates: JSON.parse(readFileSync('src/lib/saved.json','utf8')).rates, stale: false, savedAt: 1796880000 }))
await p.route('**/api/holdings**',r=>J(r,[['WIF',6,'1500000001','176'],['JUP',6,'500000000','50']].map(([s,d,raw,v])=>({mint:M[s],native:false,name:s,symbol:s,decimals:d,raw,priceUsd:'1',valueUsd:v,reserveUsd:'1000000'}))))
await p.route('**/api/quote**',r=>{const u=new URL(r.request().url());J(r,{ok:true,mint:u.searchParams.get('mint'),raw:u.searchParams.get('raw'),out:'170000000',minOut:'168000000',impact:0.001,slippageBps:100,venues:['X'],at:1})})
let n=0; await p.route('**/api/swap/build',r=>{const q=r.request().postDataJSON(); n++; built=q; if(mode==='changed')return J(r,{state:'changed',quote:{ok:true,mint:q.mint,raw:q.raw,out:'150000000',minOut:'148000000',impact:0.001,slippageBps:100,venues:['X'],at:1}}); const wire=getBase64EncodedWireTransaction(compileTransaction(pipe(createTransactionMessage({version:0}),m=>setTransactionMessageFeePayer(address(W),m),m=>setTransactionMessageLifetimeUsingBlockhash({blockhash:address(W),lastValidBlockHeight:1n},m),m=>appendTransactionMessageInstructions([{programAddress:address('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'),accounts:[{address:address(W),role:AccountRole.WRITABLE_SIGNER}],data:new Uint8Array([n])}],m))));const bytes=Buffer.from(wire,'base64');bytes.fill(n,1,65);const tx=bytes.toString('base64'); lastTx=tx;J(r,{state:'ready',tx,receipt:'test-only-receipt',quote:{ok:true,mint:q.mint,raw:q.raw,out:'170000000',minOut:'168000000',impact:0.001,slippageBps:100,venues:['X'],at:1},lastBlock:1,networkFeeLamports:'5000'})})
await p.route('**/api/swap/send',r=>{check('send carries the prepared receipt',r.request().postDataJSON().receipt==='test-only-receipt');sends++;return mode==='lost'?r.abort():mode==='refuse'?J(r,{code:'REFUSED',message:'Solana turned this sale down.'},400):J(r,'ok')})
await p.route('**/api/swap/status**',r=>J(r,answer))
await p.route('**/api/signatures**',r=>J(r,{code:'BAD',message:'x'},502))
await p.addInitScript(W=>{const d=Date.now;Date.now=()=>d()+(window.__skew||0);const l=[];const acc={address:W,publicKey:new Uint8Array(32),chains:['solana:mainnet'],features:['solana:signTransaction']};const w={version:'1.0.0',name:'FakeWallet',icon:'data:image/svg+xml;base64,PHN2Zy8+',chains:['solana:mainnet'],accounts:[acc],features:{'standard:connect':{version:'1.0.0',connect:async()=>({accounts:[acc]})},'solana:signTransaction':{version:'1.0.0',signTransaction:async i=>{window.__signed=btoa(String.fromCharCode(...i.transaction));if(window.__reject)throw new Error('no');return[{signedTransaction:i.transaction}]}}}}
 const cb=({register})=>register(w);window.addEventListener('wallet-standard:app-ready',e=>cb(e.detail));try{window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:cb}))}catch{}},W)
await p.goto(H+'/method'); await p.evaluate(async([W,raw])=>{const v=JSON.parse(raw,(_,x)=>x&&typeof x==='object'&&typeof x.$n==='string'?BigInt(x.$n):x);await new Promise(r=>{const q=indexedDB.open('keyval-store');q.onupgradeneeded=()=>q.result.createObjectStore('keyval');q.onsuccess=()=>{const t=q.result.transaction('keyval','readwrite');t.objectStore('keyval').put(v,'offset:import:'+W);t.oncomplete=()=>{q.result.close();r()}}})},[W,JSON.stringify(imp)])
await p.goto(H); await p.getByRole('button',{name:'Use FakeWallet'}).click(); await p.waitForURL('**/w/'+W)
await p.goto(H+`/w/${W}/sell`)
const holding = p.locator('.holdings > li', { has: p.getByRole('heading', { name: 'WIF', exact: true }) })
await holding.waitFor()
check('uncertain FIFO is excluded from sale recommendations', await holding.getByText('The oldest purchase cannot be established yet.', { exact: false }).isVisible() && await holding.getByRole('button', { name: 'Preview a sale' }).count() === 0)
// Give the fabricated deposit a fabricated dated purchase before exercising the signing paths.
await p.evaluate(async ([wallet, mint]) => {
  await new Promise((resolve, reject) => {
    const request = indexedDB.open('keyval-store')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const tx = request.result.transaction('keyval', 'readwrite')
      tx.objectStore('keyval').put([{ id: 'synthetic-cost', key: `qa-order-deposit:${mint}`, date: '2026-03-09', time: '12:00', amount: '0.000001', paid: '0.000001', currency: 'USD' }], `offset:costs:${wallet}`)
      tx.oncomplete = () => { request.result.close(); resolve() }
    }
  })
}, [W, M.WIF])
await p.reload()
await holding.getByRole('button', { name: 'Half' }).click()
await holding.getByRole('button', { name: 'Preview a sale' }).click()
await holding.getByRole('button', { name: 'Sell…' }).waitFor()
await p.evaluate(() => { window.__skew = 41000 }); await p.waitForTimeout(1300)
check('expired planning quote removes proceeds and the sell action', await holding.getByText('This quote expired.', { exact: false }).isVisible() && await holding.getByRole('button', { name: 'Sell…' }).count() === 0)
await p.evaluate(() => { window.__skew = 0 })
const open = async () => {
  const li = p.locator('.holdings > li', { has: p.getByRole('heading', { name: 'WIF', exact: true }) })
  await li.waitFor()
  if (await li.getByRole('button', { name: 'Half' }).count()) await li.getByRole('button', { name: 'Half' }).click()
  await li.getByRole('button', { name: /Preview a sale|Get a new/ }).click()
  await li.getByRole('button', { name: 'Sell…' }).click()
  await p.locator('dialog').getByRole('button', { name: 'FakeWallet' }).click()
}
const approve = async () => { await p.getByRole('button', { name: 'Approve in wallet' }).click(); await p.waitForTimeout(1200) }
const alert = () => p.locator('dialog [role=alert]').innerText()
const notice = () => p.locator('section.notice').allInnerTexts().then((x) => x.join(' '))
const close = () => p.locator('dialog').getByText('Close').click()

await open(); await p.getByRole('button', { name: 'Approve in wallet' }).waitFor()
const said = await p.locator('dialog').innerText()
check('review names the amount, the least you get and your own wallet', said.includes('Sell 750 WIF') && said.includes('$168.00') && said.includes(`${W.slice(0, 4)}…${W.slice(-4)}`))
check('what was quoted is what was built', built.mint === M.WIF && built.raw === '750000000' && built.wallet === W)
await p.evaluate(() => { window.__reject = true }); await approve()
check('what was reviewed is what the wallet was asked to sign', (await p.evaluate(() => window.__signed)) === lastTx)
check('cancelling in the wallet sells nothing', (await alert()).includes('nothing was sold') && sends === 0)
await p.evaluate(() => { window.__reject = false }); await close()

await open(); await p.getByRole('button', { name: 'Approve in wallet' }).waitFor()
await p.evaluate(() => { window.__skew = 41000 }); await p.waitForTimeout(1300)
check('an old price cannot be approved', (await p.getByRole('button', { name: 'Approve in wallet' }).count()) === 0 && (await p.getByText('Price expired').count()) === 1)
await p.evaluate(() => { window.__skew = 0 }); await close()

mode = 'changed'; await open(); await p.waitForTimeout(800)
check('a worse price goes back for review', (await alert()).includes('price dropped')); await close()

mode = 'refuse'; await open(); await approve()
check('refusal scenario reached the send endpoint', sends > 0)
check('a sale Solana refused is not left pending', (await alert()).includes('turned this sale down') && !(await notice()).includes('Waiting')); await close()

mode = 'lost'; sends = 0; await open(); await approve(); await p.waitForTimeout(800)
check('a lost answer is watched, and never sent twice', (await notice()).includes('Waiting for Solana') && sends === 1)
await p.reload(); await p.locator('section.notice').first().waitFor()
check('a refresh still watches it', (await notice()).includes('Waiting for Solana'))
answer = 'expired'; await p.getByText('never reached Solana').waitFor({ timeout: 9000 })
check('a sale that never landed says nothing was sold', (await notice()).includes('Nothing was sold'))
await p.getByRole('button', { name: 'OK' }).click()

mode = 'ok'; answer = 'confirmed'; await p.waitForTimeout(500); await open(); await approve(); await p.getByText('sale went through').waitFor({ timeout: 9000 })
check('a confirmed sale offers the receipt', (await p.getByRole('link', { name: /Solscan/ }).count()) > 0)
await b.close()
process.exit(wrong ? 1 : 0)
