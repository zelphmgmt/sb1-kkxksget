export const formatUSDC = (cents: number): string => {
  const usdc = cents / 100;
  return usdc.toFixed(2);
};

export const centsToLamports = (cents: number): number => {
  return cents * 10000;
};

export const connectWallet = async (): Promise<string | null> => {
  throw new Error('Wallet connection is temporarily disabled. Payment features coming soon!');
};

export const disconnectWallet = async (): Promise<void> => {
  return;
};

export const getWalletProvider = () => {
  return null;
};
