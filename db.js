import mongoose from "mongoose";

/**
 * Connects to MongoDB with the connection string in the MONGODB_URI environment variable.
 * - Locally it comes from the .env file (loaded with dotenv in app.js / seed.js).
 * - In production it's set in the host's dashboard, never in the code.
 */
export async function connectDB() {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error(
      "The MONGODB_URI environment variable is missing. Create a .env file (copy .env.example) " +
        "or set it in your host's dashboard."
    );
  }

  await mongoose.connect(uri);
  console.log(`✔ MongoDB connected → database "${mongoose.connection.name}" on ${mongoose.connection.host}`);
}
