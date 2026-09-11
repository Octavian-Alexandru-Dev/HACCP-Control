// Firestore helpers for the authenticated user's own staff/{uid} document —
// role (read elsewhere via staff-shared.jsx's useStaffSession) plus the
// digital signature stamped on PDF reports (Report.jsx).
import { doc, updateDoc, getDoc } from "firebase/firestore";
import { db } from "./firebase-db";

export function staffDocRef(uid) {
  return doc(db, "staff", uid);
}

export async function updateOwnSignature(uid, signatureUrl) {
  return updateDoc(staffDocRef(uid), { signatureUrl });
}

// Looks up the signature image for each operator who appears in a report
// (Report.jsx), keyed by uid. Each entry's own signature is stamped on
// their own entries only — never one operator's signature on another's
// record, and never on an entry nobody actually created (see
// PrintReport.jsx).
export async function fetchSignatures(userIds) {
  const uniqueIds = [...new Set(userIds)];
  const entries = await Promise.all(uniqueIds.map(async (uid) => {
    const snap = await getDoc(staffDocRef(uid));
    return [uid, snap.exists() ? (snap.data().signatureUrl || null) : null];
  }));
  return Object.fromEntries(entries);
}
