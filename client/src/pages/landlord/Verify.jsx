import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthCard from '../../components/AuthCard.jsx';
import { ID_STEPS, CardStep, FaceStep, DoneStep, saveCard } from '../../components/IdSteps.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { useBack } from '../../lib/back.js';

// why the landlord was sent here, and where they go once verified
const GATES = {
  list: { reason: 'Finish verifying before you list a room. Tenants trust verified landlords.', then: '/landlord/rooms/new' },
  addTenant: { reason: 'Finish verifying before you add tenants.', then: '/landlord/tenants/new' },
};

// Verify your identity: Ghana Card → face check → verified
export default function Verify() {
  const nav = useNavigate();
  const say = useToast();
  const { state } = useLocation();
  const { user, setUser } = useAuth();
  const gate = GATES[state?.for];
  const from = state?.from || '/landlord/account';

  const [step, setStep] = useState(user.verified ? 5 : 3);
  const [card, setCard] = useState('');
  const [photo, setPhoto] = useState(null);
  const [face, setFace] = useState(0);
  const [error, setError] = useState('');
  // phone Back from the selfie goes back to the card photo
  useBack(() => (setError(''), setStep(3)), step === 4 && face < 100);
  const [busy, setBusy] = useState(false);

  // what the main button does on each step
  const next = async () => {
    setError('');
    if (step === 3) {
      setBusy(true);
      try {
        await saveCard(card, photo);
        setStep(4);
      } catch (e) {
        setError(e.message);
      } finally {
        setBusy(false);
      }
    } else if (step === 4) {
      if (face < 100) return setError('Finish the face check');
      setStep(5);
    } else {
      say('You are verified. Thank you.');
      nav(gate?.then || from, { replace: true });
    }
  };

  return (
    <AuthCard
      title={step === 5 ? 'You are verified' : 'Verify your identity'}
      stepLabel={step === 5 ? 'All done' : `Step ${step - 2} of 2`}
      progress={Math.round(((step + 1) / 6) * 100)}
      steps={ID_STEPS}
      current={step}
      icon={step === 3 ? 'file' : null}
      error={error}
      busy={busy}
      closeTo={from}
      onBack={step === 4 && face < 100 ? () => (setError(''), setStep(3)) : null}
      nextLabel={step === 5 ? 'Continue' : 'Next'}
      nextDisabled={step === 4 && face < 100}
      onNext={next}
    >
      {step === 3 && <CardStep reason={gate?.reason} card={card} onCard={(v) => (setCard(v), setError(''))} photo={photo} onPhoto={(f) => (setPhoto(f), setError(''))} />}
      {step === 4 && <FaceStep face={face} setFace={setFace} onError={setError} onVerified={setUser} />}
      {step === 5 && <DoneStep name={user.name} role={user.role} />}
    </AuthCard>
  );
}
