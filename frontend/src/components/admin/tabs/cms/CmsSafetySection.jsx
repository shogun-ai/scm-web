import SafetyNoticesAdmin from '../../../SafetyNoticesAdmin';

// Аюулгүй байдлын мэдээлэл. Prism Sky panels render directly on the sky.
export default function CmsSafetySection({ token, uploadImage }) {
  return <SafetyNoticesAdmin token={token} uploadImage={uploadImage} />;
}
