import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Sheet from "./Sheet.jsx";
import Icon from "./Icon.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useToast } from "../lib/toast.jsx";
import { typePhone } from "../lib/phone.js";
import { NETWORKS, networkFor } from "../lib/payout.js";
import { Mark } from "./PayoutFields.jsx";
import { fmtD } from "../lib/tenants.js";
import {
  PLAN_PRICE,
  SMS_PRICE,
  PLAN_MONTHS,
  SMS_PACKS,
  BOOSTS,
  money2,
  chargeOf,
  planUntil,
} from "../lib/plan.js";
import { money } from "../lib/rooms.js";
import { CALL_PACKS } from "../lib/credit.js";
import MomoOtp from "./MomoOtp.jsx";

// what the network said when a MoMo prompt did not go through: [icon, colour, title, text, main button]
export const FAILS = {
  declined: [
    "close",
    "no",
    "Payment not approved",
    "The payment was declined or the PIN was wrong. No money was taken.",
    "Try again",
  ],
  low: [
    "cash",
    "no",
    "Not enough money",
    "There is not enough money in the MoMo wallet for this payment. No money was taken. Top up, then try again.",
    "Try again",
  ],
  timeout: [
    "info",
    "wait",
    "The prompt timed out",
    "Nobody approved the prompt in time, so it expired. No money was taken.",
    "Send again",
  ],
  check: [
    "info",
    "wait",
    "We are checking with your network",
    "Your network has not confirmed this payment yet. If money left your wallet, it shows here once confirmed, or comes back to you within 24 hours. We will text you either way.",
    "Done",
  ],
};
const netName = (k) => (NETWORKS.find(([v]) => v === k) || NETWORKS[0])[1];

// Pay by MoMo for the plan (kind "plan"), SMS ("sms"), a room boost ("boost") or call credit ("credit"): choose, wait for the PIN prompt, then done or what went wrong
export default function PaySheet({
  kind,
  plan,
  sms,
  room,
  credit,
  then,
  onClose,
  onPaid,
}) {
  const { user } = useAuth();
  const nav = useNavigate();
  const say = useToast();
  const isPlan = kind === "plan";
  const isBoost = kind === "boost";
  const isCredit = kind === "credit";
  const [qty, setQty] = useState(
    isPlan ? 1 : isBoost ? 7 : isCredit ? 30 : 100,
  );
  const [net, setNet] = useState(networkFor(user.phone) || "mtn");
  const [phone, setPhone] = useState(typePhone(user.phone || ""));
  const [step, setStep] = useState(0); // 0 choose, 1 waiting for the PIN, 2 did not go through
  const [fail, setFail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const [otp, setOtp] = useState(false); // the network asked for a one-time code first
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const sub = isPlan
    ? PLAN_PRICE * qty
    : isCredit
      ? CALL_PACKS.find(([m]) => m === qty)[1]
      : isBoost
        ? BOOSTS.find(([d]) => d === qty)[1]
        : Math.round(qty * SMS_PRICE * 100) / 100;
  const total = sub + chargeOf(sub);
  const pn = networkFor(phone);
  const mis = pn && pn !== net;
  const boostEnd =
    isBoost && room.boosted_until && new Date(room.boosted_until) > new Date()
      ? new Date(room.boosted_until)
      : null;
  const until = isPlan
    ? planUntil(plan, qty)
    : isBoost
      ? new Date(Math.max(boostEnd || 0, Date.now()) + qty * 864e5)
      : null;

  // ask the server how the payment is going until it is done
  const poll = () => {
    timer.current = setTimeout(async () => {
      if (!ref.current) return;
      try {
        const { payment: p } = await api("/payments/" + ref.current);
        if (p.status === "success") {
          ref.current = null;
          onClose();
          onPaid?.(p);
          say(
            isCredit
              ? p.qty + " minutes added to your call credit."
              : isPlan
                ? "Plan paid until " +
                  fmtD(new Date(p.plan.paidTo)) +
                  "." +
                  (plan.state === "paused"
                    ? " Your rooms are back on the map."
                    : "")
                : isBoost
                  ? "Room boosted until " + fmtD(new Date(p.boostedUntil)) + "."
                  : p.qty + " SMS added. You have " + p.sms.left + " SMS left.",
          );
        } else if (p.status === "failed" || p.status === "checking") {
          ref.current = null;
          setFail(
            p.status === "checking"
              ? "check"
              : FAILS[p.reason]
                ? p.reason
                : "declined",
          );
          setStep(2);
        } else (setOtp(p.status === "otp"), poll());
      } catch {
        poll();
      }
    }, 2000);
  };

  // send the MoMo prompt
  const submit = async () => {
    if (!/^0\d{9}$/.test(phone.replace(/\s/g, "")))
      return setError("Enter a 10-digit MoMo number starting with 0");
    if (mis) return setError("The number and the network don't match");
    setError("");
    setBusy(true);
    try {
      // while developing, localStorage "agxSim" makes the stand-in answer declined, low, timeout or check
      const sim = import.meta.env.DEV
        ? localStorage.getItem("agxSim") || undefined
        : undefined;
      const body = {
        network: net,
        phone,
        sim,
        ...(isPlan
          ? { months: qty }
          : isBoost
            ? { days: qty }
            : isCredit
              ? { minutes: qty }
              : { qty }),
      };
      const url = isCredit
        ? "/credit/buy"
        : isPlan
          ? "/landlord/plan/pay"
          : isBoost
            ? "/landlord/rooms/" + room.id + "/boost"
            : "/landlord/plan/sms";
      const { payment } = await api(url, { method: "POST", body });
      ref.current = payment.ref;
      setOtp(false);
      setStep(1);
      poll();
    } catch (e) {
      // a paused plan: pay for the plan first
      if (e.code === "plan_paused")
        return (
          onClose(),
          say(e.message),
          nav("/landlord/plan", { state: { pay: "plan" } })
        );
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // stop waiting for the prompt
  const cancel = () => {
    if (ref.current)
      api("/payments/" + ref.current + "/cancel", { method: "POST" }).catch(
        () => {},
      );
    ref.current = null;
    setOtp(false);
    clearTimeout(timer.current);
    setStep(0);
    say("Payment cancelled. No money was taken.");
  };
  const close = () => {
    if (step === 1) cancel();
    onClose();
  };

  const F = FAILS[fail] || FAILS.declined;
  const isCheck = fail === "check";
  const opts = isCredit
    ? CALL_PACKS.map(([m, p]) => [m, m + " minutes", money(p)])
    : isPlan
      ? PLAN_MONTHS.map((m) => [
          m,
          m + (m === 1 ? " month" : " months"),
          money(PLAN_PRICE * m),
        ])
      : isBoost
        ? BOOSTS.map(([d, p]) => [d, d + " days", money(p)])
        : SMS_PACKS.map((k) => [k, k + " SMS", money2(k * SMS_PRICE)]);

  return (
    <Sheet
      title={
        isCredit
          ? "Call credit"
          : isPlan
            ? "Pay for your plan"
            : isBoost
              ? "Boost this room"
              : "Buy SMS"
      }
      onClose={close}
      foot={
        step === 0 ? (
          <button className="btn grow lpp-go" onClick={submit} disabled={busy}>
            {busy ? "Please wait…" : "Pay " + money2(total)}
          </button>
        ) : step === 1 ? (
          <button className="btn sec grow" onClick={cancel}>
            Cancel
          </button>
        ) : null
      }
    >
      {step === 0 && (
        <div className="lpp-col">
          {isCredit ? (
            <div className="hm-crbal">
              <span>
                <small>You have</small>
                <b>{credit} min</b>
              </span>
              <p>
                Calls in AGENTX are free over the internet. Call credit is for
                ringing a landlord's normal phone when they are offline. Your
                number stays private.
              </p>
            </div>
          ) : isBoost ? (
            <div className="bst-hero">
              <span className="top-tag">
                <Icon name="up" size={12} />
                Top
              </span>
              <b>
                {room.type} · {room.area} · {money(room.price)}/month
              </b>
              <p>
                Your room shows near the top when tenants search for a room like
                it, with a "Top" label. Tenants pay nothing extra.
              </p>
              <small>
                {boostEnd
                  ? "Boosted until " +
                    fmtD(boostEnd) +
                    ". Days you add start after that."
                  : "Not boosted now."}
              </small>
            </div>
          ) : (
            <div className="hm-crbal">
              <span>
                <small>{isPlan ? "Your plan" : "SMS for reminders"}</small>
                <b>{isPlan ? "GH₵49 a month" : "100 for GH₵5"}</b>
              </span>
              <p>
                {isPlan
                  ? "Covers your rooms on the map and your tenant and rent page. Paying now keeps it on until " +
                    fmtD(until) +
                    "."
                  : "You have " +
                    sms.left +
                    " SMS left. Bought SMS never run out."}
              </p>
            </div>
          )}
          <div className="lpp-grp">
            <span className="lbl">
              {isCredit
                ? "Pick a pack"
                : isPlan
                  ? "How many months"
                  : isBoost
                    ? "How long"
                    : "How many"}
            </span>
            <div className="hm-pks">
              {opts.map(([v, label, price]) => (
                <button
                  key={v}
                  className={"hm-pk" + (qty === v ? " on" : "")}
                  onClick={() => (setQty(v), setError(""))}
                  aria-pressed={qty === v}
                >
                  <b>{label}</b>
                  <span>{price}</span>
                </button>
              ))}
            </div>
            {isCredit && (
              <span className="hint">
                Credit lasts 30 days. Each call uses at least 1 minute.
              </span>
            )}
            {isBoost && (
              <span className="hint">
                Boosted until {fmtD(until)}. Then it goes back to its normal
                place.
              </span>
            )}
          </div>
          <div className="lpp-grp">
            <span className="lbl">Pay with</span>
            {NETWORKS.map(([v, label]) => {
              return (
                <button
                  key={v}
                  className={"pm" + (net === v ? " on" : "")}
                  onClick={() => (setNet(v), setError(""))}
                  role="radio"
                  aria-checked={net === v}
                >
                  <i />
                  <Mark k={v} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <label className="lpp-grp">
            <span className="lbl">MoMo number</span>
            <input
              className="in"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => (
                setPhone(typePhone(e.target.value)),
                setError("")
              )}
              placeholder="024 123 4567"
            />
          </label>
          {mis && (
            <div className="note">
              <Icon name="info" size={16} />
              <span>
                This number looks like {netName(pn)}, not {netName(net)}. Pick{" "}
                {netName(pn)} or use another number.
              </span>
            </div>
          )}
          {then && (
            <div className="note">
              <Icon name="info" size={16} />
              <span>
                Once it is paid, we ring {then.split(/\s+/)[0]}'s phone straight
                away.
              </span>
            </div>
          )}
          <div className="lpp-sum">
            <div>
              <span>
                {isCredit
                  ? qty + " minutes"
                  : isPlan
                    ? "Plan"
                    : isBoost
                      ? "Boost"
                      : qty + " SMS"}
              </span>
              <b>{money2(sub)}</b>
            </div>
            <div>
              <span>Payment charge</span>
              <b>{money2(chargeOf(sub))}</b>
            </div>
            <div className="t">
              <span>Total</span>
              <b>{money2(total)}</b>
            </div>
          </div>
        </div>
      )}

      {step === 1 && otp && (
        <MomoOtp
          url={"/payments/" + ref.current}
          phone={phone}
          onSent={() => setOtp(false)}
        />
      )}
      {step === 1 && !otp && (
        <div className="lpp-wait">
          <span className="spin" />
          <b>Check your phone</b>
          <span>
            A prompt for {money2(total)} was sent to {phone}. Enter your MoMo
            PIN to approve.
          </span>
        </div>
      )}

      {step === 2 && (
        <div className="pf-box" role="alert">
          <span className={"pf-ic " + F[1]}>
            <Icon name={F[0]} />
          </span>
          <b>{F[2]}</b>
          <span>{F[3]}</span>
          <div className="pf-acts">
            <button
              className="btn grow lpp-go"
              onClick={() =>
                isCheck
                  ? (onClose(),
                    say("We will text you as soon as your network confirms."))
                  : (setStep(0), setFail(""))
              }
            >
              {F[4]}
            </button>
            {isCheck ? (
              <button
                className="btn sec grow"
                onClick={() => (
                  onClose(),
                  say(
                    "Thanks. The AGENTX team will check this payment with your network and text you.",
                  )
                )}
              >
                Report a problem
              </button>
            ) : (
              <button className="btn sec grow" onClick={onClose}>
                Close
              </button>
            )}
          </div>
        </div>
      )}

      {error && <span className="err">{error}</span>}
    </Sheet>
  );
}
