import { db, firebase } from "../../firebase";
import { normalizeWallPin, normalizeWallPins } from "../../utils/wallPins";

export class WallPinRepository {
  constructor(userId) {
    this.userId = userId;
  }

  pinsRef() {
    return db.collection("users").doc(this.userId).collection("wallPins");
  }

  async listPins() {
    const snap = await this.pinsRef().where("ownerUid", "==", this.userId).get();
    return normalizeWallPins(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
  }

  async savePin(pin) {
    const normalized = normalizeWallPin(pin);
    if (!normalized) throw new Error("Wall pin is incomplete");
    const payload = Object.fromEntries(
      Object.entries({
        ...normalized,
        ownerUid: this.userId,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        createdAt: normalized.createdAt || firebase.firestore.FieldValue.serverTimestamp(),
      }).filter(([, value]) => value !== undefined)
    );
    await this.pinsRef().doc(normalized.id).set(payload, { merge: true });
    return normalized.id;
  }

  async deletePin(pinId) {
    if (!pinId) return;
    await this.pinsRef().doc(String(pinId)).delete();
  }
}

export const createWallPinRepository = (userId) => new WallPinRepository(userId);
