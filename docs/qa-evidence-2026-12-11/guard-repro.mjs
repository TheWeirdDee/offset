import {createRequire} from 'node:module';
import {checkOutcome} from '../../src/server/guard.ts';
const require=createRequire(new URL('../../package.json', import.meta.url));const {getBase58Encoder}=require('@solana/kit');
const ME='7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',THEM='9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',BONK='DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',OTHER='JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const tok=(mint,n,delegate)=>{const d=Buffer.alloc(165);d.set(getBase58Encoder().encode(mint));d.set(getBase58Encoder().encode(ME),32);d.writeBigUInt64LE(n,64);if(delegate){d.writeUInt32LE(1,72);d.set(getBase58Encoder().encode(delegate),76);d.writeBigUInt64LE(50n,121);}return{lamports:2039280,owner:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',data:[d.toString('base64'),'base64']}};
const sol=n=>({lamports:n,owner:'11111111111111111111111111111111',data:['','base64']});
const before=[sol(1e9),tok(BONK,100n),tok(USDC,0n),tok(OTHER,50n,ME)];
const after=[sol(1e9-5000),tok(BONK,0n),tok(USDC,1000n),tok(OTHER,50n,THEM)];
console.log('Existing delegate changed to another authority:',checkOutcome({wallet:ME,mint:BONK,raw:100n,minOut:1000n,keys:[ME,'b','u','o'],before,after}));
