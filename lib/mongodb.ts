import { MongoClient } from "mongodb";

const globalMongo = globalThis as typeof globalThis & { mongoClient?: MongoClient };

export async function getScrapingDatabase() {
  const uri = process.env.MONGODB_URI;
  const databaseName = process.env.MONGODB_DATABASE;
  if (!uri || !databaseName) {
    throw new Error("Configurez MONGODB_URI et MONGODB_DATABASE dans .env.local.");
  }

  const client = globalMongo.mongoClient ?? new MongoClient(uri, { serverSelectionTimeoutMS: 8_000 });
  globalMongo.mongoClient = client;
  await client.connect();
  return client.db(databaseName);
}
