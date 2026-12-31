/** Where the app connects. Every value can be replaced at build time. */
const env = import.meta.env;

export const config = {
  passphrase: env.VITE_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015',
  rpcUrl: env.VITE_RPC_URL || 'https://soroban-testnet.stellar.org',
  horizonUrl: env.VITE_HORIZON_URL || 'https://horizon-testnet.stellar.org',
  friendbotUrl: env.VITE_FRIENDBOT_URL || 'https://friendbot.stellar.org',
  contractId: env.VITE_CONTRACT_ID || 'CDNW44BQFC3Z2P3C4VS66YCPOQME3M32WVJF7ZFL3LKDFUNAJFGIBGAV',
  /** The second contract: more kinds of rule, money from other people, and gifts. New vaults start here. */
  vaultsId: env.VITE_VAULTS_CONTRACT_ID || 'CCILSO3W3TLQHSCKO23IOR75WZUMI7ALKVVWF55ZIRI7PXABMOZHVT5G',
  /** Does automatic saving. The app offers it only when the backend says it can run the savings. */
  autoId: env.VITE_AUTO_CONTRACT_ID || 'CBT7JZG6AXBDF6BBWMJ2JVNA676IU4C6ERDCTZCVBLLLP2F77D4B2JTE',
  usdcId: env.VITE_USDC_CONTRACT_ID || 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
  /** Where the backend is. Empty means there isn't one, and everything to do with friends stays off. */
  apiUrl: (env.VITE_API_URL || '').replace(/\/$/, ''),
  usdcIssuer: env.VITE_USDC_ISSUER || 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
};

if (config.passphrase !== 'Test SDF Network ; September 2015') {
  throw new Error('Breakday runs on Testnet only until the lock has been checked by outside experts.');
}
