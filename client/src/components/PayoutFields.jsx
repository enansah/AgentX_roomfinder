import { useState } from 'react';
import Icon from './Icon.jsx';
import CodeField from './CodeField.jsx';
import { typePhone } from '../lib/phone.js';
import { NETWORKS, BANKS, markFor, logoFor } from '../lib/payout.js';

// a network's or bank's logo, or a small coloured letter mark when we have no logo
export function Mark({ k }) {
  const logo = logoFor(k);
  if (logo)
    return (
      <span className="po-logo po-img" style={{ background: logo.bg }}>
        <img src={logo.src} alt="" />
      </span>
    );
  const [t, bg, fg] = markFor(k);
  return (
    <b className="po-logo" style={{ background: bg, color: fg }}>
      {t}
    </b>
  );
}

// the form's starting values from saved payout details, falling back to the person's phone
export const payoutStart = (payout, phone, networkFor) => ({
  kind: payout?.kind || 'momo',
  network: payout?.network || networkFor(phone) || 'mtn',
  phone: typePhone(payout?.kind === 'momo' ? payout.number : phone),
  bank: payout?.bank || '',
  acct: payout?.kind === 'bank' ? payout.number : '',
});
// what to send to the server
export const payoutBody = (v) => (v.kind === 'bank' ? { kind: 'bank', bank: v.bank, number: v.acct } : { kind: 'momo', network: v.network, number: v.phone });

// the code before the change is saved (step: lib/usePayoutCode.js)
export function PayoutCode({ step, onError }) {
  const { sent } = step;
  const ask = (way) => (onError(''), step.ask(way).catch((e) => onError(e.message)));
  return (
    <>
      <p className="muted">To keep your money safe, we check it's you before changing where it goes.</p>
      <CodeField
        phone={sent.to}
        via={sent.via}
        value={step.code}
        onChange={step.setCode}
        onResend={() => ask()}
        onOther={sent.other ? () => ask(sent.other) : null}
        devCode={sent.devCode}
      />
    </>
  );
}

// Where money is paid to: MoMo (network + number) or bank (bank + account number); used for rent and hostel fees
export default function PayoutFields({ v, set }) {
  const [open, setOpen] = useState(''); // 'net' or 'bank' list
  const [note, setNote] = useState(false);
  const netLabel = (NETWORKS.find(([k]) => k === v.network) || NETWORKS[0])[1];
  return (
    <div className="po">
      <div className="segs">
        {[
          ['momo', 'Mobile money', 'phone'],
          ['bank', 'Bank account', 'bank'],
        ].map(([k, label, icon]) => (
          <button key={k} className={'seg' + (v.kind === k ? ' on' : '')} aria-pressed={v.kind === k} onClick={() => set({ kind: k })}>
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </div>

      {v.kind === 'momo' ? (
        <>
          <div className="po-col">
            <span className="field-label">Network</span>
            <button className="po-pick" aria-expanded={open === 'net'} onClick={() => setOpen(open === 'net' ? '' : 'net')}>
              <span className="po-net">
                <Mark k={v.network} />
                {netLabel}
              </span>
              <Icon name="down" className={open === 'net' ? 'po-ch on' : 'po-ch'} />
            </button>
            {open === 'net' && (
              <div className="po-banks">
                {NETWORKS.map(([k, label]) => (
                  <button
                    key={k}
                    className={'po-bank' + (v.network === k ? ' on' : '')}
                    onClick={() => {
                      set({ network: k });
                      setOpen('');
                    }}
                  >
                    <span className="po-net">
                      <Mark k={k} />
                      {label}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="po-col">
            <span className="field-label">MoMo number</span>
            <input
              className="in"
              type="tel"
              inputMode="tel"
              value={v.phone}
              onChange={(e) => set({ phone: typePhone(e.target.value) })}
              placeholder="024 123 4567"
            />
          </label>
        </>
      ) : (
        <>
          <div className="po-col">
            <span className="field-label">Bank</span>
            <button className="po-pick" aria-expanded={open === 'bank'} onClick={() => setOpen(open === 'bank' ? '' : 'bank')}>
              <span className="po-net">
                {v.bank && <Mark k={v.bank} />}
                {v.bank || 'Choose your bank'}
              </span>
              <Icon name="down" className={open === 'bank' ? 'po-ch on' : 'po-ch'} />
            </button>
            {open === 'bank' && (
              <div className="po-banks">
                {BANKS.map((b) => (
                  <button
                    key={b}
                    className={'po-bank' + (v.bank === b ? ' on' : '')}
                    onClick={() => {
                      set({ bank: b });
                      setOpen('');
                    }}
                  >
                    <span className="po-net">
                      <Mark k={b} />
                      {b}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="po-col">
            <span className="field-label">Account number</span>
            <input
              className="in"
              inputMode="numeric"
              value={v.acct}
              onChange={(e) => set({ acct: e.target.value.replace(/\D/g, '').slice(0, 16) })}
              placeholder="1234567890123"
            />
          </label>
        </>
      )}

      {note ? (
        <div className="po-wait">
          <Icon name="info" size={18} />
          <span>The name check comes when payments are connected. You can save your details now.</span>
        </div>
      ) : (
        <button className="btn sec sm po-chk" onClick={() => setNote(true)}>
          <Icon name="check" size={16} /> Check the account name
        </button>
      )}
      <small className="po-n">The payment provider checks the name with the bank or network. Money is paid out the next working day.</small>
    </div>
  );
}
