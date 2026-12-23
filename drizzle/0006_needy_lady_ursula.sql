CREATE TABLE "model_prices" (
	"model" text PRIMARY KEY NOT NULL,
	"price" jsonb NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
