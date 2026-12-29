// Throwaway MongoDB replica set (change streams need one). Used by `npm run dev` and the tests.
import { MongoMemoryReplSet } from "mongodb-memory-server";

export async function startMongo({ port } = {}) {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
    ...(port && { instanceOpts: [{ port }] }),
  });
  return { uri: replSet.getUri(), stop: () => replSet.stop() };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const mongo = await startMongo({ port: Number(process.env.MONGO_PORT || 27099) });
  console.log(mongo.uri);
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      await mongo.stop();
      process.exit(0);
    });
  }
}
