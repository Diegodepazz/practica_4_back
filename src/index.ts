import { ApolloServer } from "apollo-server";
import { typeDefs } from "./graphql/schema";
import { resolvers } from "./graphql/resolvers";
import { connectToMongo } from "./db/mongo";
import { getUserFromToken } from "./auth";

const start = async () => {
  await connectToMongo();

  const server = new ApolloServer({
    typeDefs,
    resolvers,
    context: async ({ req }) => {
      const authHeader = req.headers.authorization || "";
      const token = authHeader.startsWith("Bearer ")
        ? authHeader.substring(7)
        : authHeader;

      const user = token ? await getUserFromToken(token) : null;
      return { user };
    },
  });

  await server.listen({ port: 4002 });
  console.log("GraphQL Project Manager funcionando y sirviendo maní 🚀");
};

start().catch((err) => {
  console.error("Apollo server error: ", err);
});