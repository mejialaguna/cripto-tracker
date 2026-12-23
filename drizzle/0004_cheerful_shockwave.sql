CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "news_stories" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "news_stories_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"url" text NOT NULL,
	"title" text NOT NULL,
	"outlet" text NOT NULL,
	"summary" text,
	"published_at" timestamp with time zone NOT NULL,
	"embedding" vector(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "news_stories_url_unique" UNIQUE("url")
);
