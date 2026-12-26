import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

// Pass firestoreDatabaseId explicitly for AI Studio Enterprise Firestore instances
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

export interface CloudUserPreferences {
  userId: string;
  displayName: string;
  city: 'Bengaluru' | 'Mumbai' | 'Delhi' | 'Hyderabad' | 'Chennai' | 'Pune';
  address: string;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  defaultBudget: number;
}

const VALID_ALLERGENS = new Set([
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
]);

export async function saveCloudPreferences(prefs: CloudUserPreferences): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== prefs.userId) return;
  const path = `users/${uid}/private/preferences`;
  try {
    await setDoc(doc(db, 'users', uid, 'private', 'preferences'), {
      userId: uid,
      displayName: prefs.displayName.slice(0, 80) || 'Twiggy Diner',
      city: prefs.city,
      address: prefs.address.slice(0, 240) || `Central District, ${prefs.city}`,
      diet: prefs.diet,
      allergens: prefs.allergens.filter((a) => VALID_ALLERGENS.has(a)).slice(0, 12),
      defaultBudget: Math.min(25000, Math.max(50, Math.round(prefs.defaultBudget))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudPreferences(): Promise<CloudUserPreferences | null> {
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  const path = `users/${uid}/private/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'preferences'));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<CloudUserPreferences>;
    if (!data.city || !data.diet) return null;
    return {
      userId: uid,
      displayName: data.displayName ?? 'Twiggy Diner',
      city: data.city,
      address: data.address ?? `Central District, ${data.city}`,
      diet: data.diet,
      allergens: Array.isArray(data.allergens) ? data.allergens : [],
      defaultBudget: typeof data.defaultBudget === 'number' ? data.defaultBudget : 500,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
