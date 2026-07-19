CREATE TABLE "model_versions" (
	"version" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"trained_at" timestamp with time zone DEFAULT now() NOT NULL,
	"train_from" timestamp with time zone,
	"train_to" timestamp with time zone,
	"params" jsonb,
	"status" text DEFAULT 'shadow' NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"model_version" text NOT NULL,
	"asset_id" integer NOT NULL,
	"quote_currency" text DEFAULT 'usd' NOT NULL,
	"target_bucket_ts" timestamp with time zone NOT NULL,
	"made_at" timestamp with time zone DEFAULT now() NOT NULL,
	"base_price" numeric NOT NULL,
	"predicted_class" text NOT NULL,
	"prob_up" numeric,
	"prob_flat" numeric,
	"prob_down" numeric,
	"predicted_return" numeric,
	"feature_hash" text,
	"actual_price" numeric,
	"actual_class" text,
	"correct" boolean,
	CONSTRAINT "predictions_model_version_asset_id_quote_currency_target_bucket_ts_pk" PRIMARY KEY("model_version","asset_id","quote_currency","target_bucket_ts")
);
--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;