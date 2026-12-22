import { useState } from 'react';

// The code step before changing where money is paid: post(body) asks the server for a code; body goes with the save
export function usePayoutCode(post) {
  const [sent, setSent] = useState(null); // where the code went, how, and the other way; null = still on the form
  const [code, setCode] = useState('');
  const ask = async (way = sent?.way) => {
    const d = await post({ via: way });
    setCode('');
    setSent(d);
  };
  const reset = () => (setSent(null), setCode(''));
  return { sent, code, setCode, ask, reset, body: { via: sent?.way, code } };
}
