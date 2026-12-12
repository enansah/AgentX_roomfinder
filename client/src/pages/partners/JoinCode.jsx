import { Navigate, useParams } from 'react-router-dom';

// a marketer's link, /join/MK-YAW24: landlord sign-up with their code filled in (it offers "List your hostel" too)
export default function JoinCode() {
  const { code = '' } = useParams();
  return <Navigate to={'/landlord/join?mk=' + encodeURIComponent(code.toUpperCase())} replace />;
}
