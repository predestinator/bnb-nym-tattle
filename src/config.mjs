export const RPC_URL = process.env.TATTLE_RPC ?? 'https://bsc-testnet-rpc.publicnode.com';
export const PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=binancecoin&vs_currencies=usd';
export const CHAIN_ID = 97;
export const ECHO_URLS = ['https://api.ipify.org', 'https://icanhazip.com', 'https://checkip.amazonaws.com'];
export const NYM_API_HOST = 'validator.nymtech.net';

// Where the requests are made from. The box egresses in Goa (ipinfo: Mapusa, Goa).
export const ORIGIN = { name: 'Goa', lat: 15.5915, lon: 73.8090 };
