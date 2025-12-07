import { Db, MongoClient } from "mongodb";
import dotenv from "dotenv";

dotenv.config();

let client: MongoClient;
let miBaseDeDatosBonita: Db;
const dbName = "dbPatata"; 

export const connectToMongo = async () => {
  try {
    const mongoUrl = process.env.MONGO_URL;

    client = new MongoClient(mongoUrl!);
    await client.connect();
    miBaseDeDatosBonita = client.db(dbName);
    console.log("Conectando al mondongo, todo ok");
  } catch (err) {
    console.log("Error de mondongo: ", err);
  }
};

export const getDb = (): Db => miBaseDeDatosBonita;