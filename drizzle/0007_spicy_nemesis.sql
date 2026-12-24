CREATE TABLE "predictor_lessons" (
	"model_version" text NOT NULL,
	"data_as_of" timestamp with time zone NOT NULL,
	"lessons" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "predictor_lessons_model_version_data_as_of_pk" PRIMARY KEY("model_version","data_as_of")
);
