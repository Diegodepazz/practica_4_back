import { ObjectId } from "mongodb";
import { getDb } from "../db/mongo";
import bcrypt from "bcryptjs";

const COLLECTION = "users";

export const createUser = async (username: string, email: string, password: string) => {
  const db = getDb();

  const yaExiste = await db.collection(COLLECTION).findOne({
    $or: [{ email }, { username }],
  });

  if (yaExiste) {
    throw new Error("Ese email o username ya está en uso, prueba otro ");
  }

  const laPasswordEncriptaJamásSabreLoQueVale = await bcrypt.hash(password, 10);

  const result = await db.collection(COLLECTION).insertOne({
    username,
    email,
    password: laPasswordEncriptaJamásSabreLoQueVale,
    createdAt: new Date(),
  });

  return result.insertedId.toString();
};

export const validateUser = async (email: string, password: string) => {
  const db = getDb();
  const user = await db.collection(COLLECTION).findOne({ email });
  if (!user) return null;

  const coincide = await bcrypt.compare(password, user.password);
  if (!coincide) return null;

  return user;
};

export const findUserById = async (id: string) => {
  const db = getDb();
  return await db.collection(COLLECTION).findOne({ _id: new ObjectId(id) });
};