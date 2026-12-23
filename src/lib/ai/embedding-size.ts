/**
 * How many numbers one embedding has. The database column has this size, so a
 * change needs a migration and new embeddings for every stored story. It has its
 * own file because drizzle-kit loads the schema without the app's environment.
 */
export const EMBEDDING_DIMENSIONS = 512;
