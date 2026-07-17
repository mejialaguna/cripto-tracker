CREATE TABLE "assets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "assets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"coingecko_id" text NOT NULL,
	"symbol" text NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_coingecko_id_unique" UNIQUE("coingecko_id")
);
--> statement-breakpoint
CREATE TABLE "ingestion_runs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ingestion_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"bucket_ts" timestamp with time zone NOT NULL,
	"provider" text DEFAULT 'coingecko' NOT NULL,
	"status" text NOT NULL,
	"requested_count" integer,
	"received_count" integer,
	"error_class" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "price_observations" (
	"asset_id" integer NOT NULL,
	"quote_currency" text DEFAULT 'usd' NOT NULL,
	"bucket_ts" timestamp with time zone NOT NULL,
	"provider_ts" timestamp with time zone,
	"collected_ts" timestamp with time zone DEFAULT now() NOT NULL,
	"price" numeric NOT NULL,
	"market_cap" numeric,
	"volume_24h" numeric,
	CONSTRAINT "price_observations_asset_id_quote_currency_bucket_ts_pk" PRIMARY KEY("asset_id","quote_currency","bucket_ts")
);
--> statement-breakpoint
ALTER TABLE "price_observations" ADD CONSTRAINT "price_observations_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;