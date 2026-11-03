const wiseRateProxy = {
  '/api/usd-brl-rate': {
    target: 'https://wise.com',
    changeOrigin: true,
    rewrite: () => '/rates/live?source=USD&target=BRL',
  },
};

export default {
  server: { proxy: wiseRateProxy },
  preview: { proxy: wiseRateProxy },
};
