-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "gaf";

-- CreateEnum
CREATE TYPE "gaf"."Scheme" AS ENUM ('sea', 'inland');

-- CreateEnum
CREATE TYPE "gaf"."Scope" AS ENUM ('office', 'ship');

-- CreateEnum
CREATE TYPE "gaf"."RequirementType" AS ENUM ('basic', 'ranking', 'visual');

-- CreateEnum
CREATE TYPE "gaf"."StaffStatus" AS ENUM ('Requested', 'Invited', 'Active', 'Declined', 'Deactivated');

-- CreateEnum
CREATE TYPE "gaf"."ChecklistStatus" AS ENUM ('Draft', 'Published', 'Retired');

-- CreateEnum
CREATE TYPE "gaf"."AuditStatus" AS ENUM ('Planned', 'In progress', 'Submitted', 'Approved');

-- CreateEnum
CREATE TYPE "gaf"."AnswerValue" AS ENUM ('yes', 'no', 'na', 'ok', 'nok');

-- CreateEnum
CREATE TYPE "gaf"."Severity" AS ENUM ('Critical', 'Major', 'Minor', 'Observation');

-- CreateEnum
CREATE TYPE "gaf"."FindingStatus" AS ENUM ('Open', 'Closed');

-- CreateEnum
CREATE TYPE "gaf"."EmissionLevel" AS ENUM ('Unknown', 'CCR 1', 'CCR 2', 'EU Stage V', 'Zero');

-- CreateTable
CREATE TABLE "gaf"."staff" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "roles" TEXT[],
    "schemes" "gaf"."Scheme"[],
    "status" "gaf"."StaffStatus" NOT NULL DEFAULT 'Requested',
    "invited_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invite_token" UUID,
    "decided_by" TEXT,
    "decided_at" TIMESTAMPTZ,
    "last_sign_in" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."companies" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."ship_types" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,

    CONSTRAINT "ship_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."audit_types" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "location" TEXT,
    "timing" TEXT,

    CONSTRAINT "audit_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."vessels" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "name" TEXT NOT NULL,
    "ship_type_id" UUID NOT NULL,
    "ref" TEXT NOT NULL,
    "company_id" UUID NOT NULL,
    "flag" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "vessels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."sections" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "type" "gaf"."RequirementType" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."elements" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "type" "gaf"."RequirementType" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "section_id" UUID,
    "roles" TEXT[],
    "max_points" INTEGER,
    "min_points" INTEGER,

    CONSTRAINT "elements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."questions" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "key" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "type" "gaf"."RequirementType" NOT NULL,
    "element_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "points" INTEGER,
    "alt" BOOLEAN NOT NULL DEFAULT false,
    "guidance" TEXT,
    "prompt" TEXT,
    "ship_types" TEXT[],
    "all_ship_types" BOOLEAN NOT NULL DEFAULT false,
    "added" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."checklists" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "status" "gaf"."ChecklistStatus" NOT NULL DEFAULT 'Draft',
    "engines" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT,
    "published_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checklists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."checklist_items" (
    "checklist_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "scope" "gaf"."Scope" NOT NULL,
    "type" "gaf"."RequirementType" NOT NULL,
    "section_code" TEXT,
    "element_code" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "points" INTEGER,
    "alt" BOOLEAN NOT NULL DEFAULT false,
    "ship_types" TEXT[],
    "all_ship_types" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "checklist_items_pkey" PRIMARY KEY ("checklist_id","question_id")
);

-- CreateTable
CREATE TABLE "gaf"."checklist_limits" (
    "checklist_id" UUID NOT NULL,
    "element_id" UUID NOT NULL,
    "max_points" INTEGER NOT NULL,
    "min_points" INTEGER NOT NULL,

    CONSTRAINT "checklist_limits_pkey" PRIMARY KEY ("checklist_id","element_id")
);

-- CreateTable
CREATE TABLE "gaf"."assignments" (
    "scheme" "gaf"."Scheme" NOT NULL,
    "ship_type_id" UUID NOT NULL,
    "audit_type_id" UUID NOT NULL,
    "checklist_id" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("ship_type_id","audit_type_id")
);

-- CreateTable
CREATE TABLE "gaf"."audits" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "ref" TEXT NOT NULL,
    "vessel_id" UUID NOT NULL,
    "audit_type_id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "auditor_user_id" UUID,
    "planned_date" DATE NOT NULL,
    "status" "gaf"."AuditStatus" NOT NULL DEFAULT 'Planned',
    "score" INTEGER,
    "submitted_at" TIMESTAMPTZ,
    "approved_at" TIMESTAMPTZ,
    "approved_by" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."answers" (
    "audit_id" UUID NOT NULL,
    "checklist_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "value" "gaf"."AnswerValue",
    "remark" TEXT,
    "photos" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "answers_pkey" PRIMARY KEY ("audit_id","question_id")
);

-- CreateTable
CREATE TABLE "gaf"."engines" (
    "id" UUID NOT NULL,
    "audit_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "application" TEXT NOT NULL,
    "fuel" TEXT NOT NULL,
    "after_treatment" TEXT NOT NULL,
    "nox" "gaf"."EmissionLevel" NOT NULL,
    "pm" "gaf"."EmissionLevel" NOT NULL,
    "kw" DECIMAL(10,2),
    "hours" DECIMAL(10,2),

    CONSTRAINT "engines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."findings" (
    "id" UUID NOT NULL,
    "scheme" "gaf"."Scheme" NOT NULL,
    "audit_id" UUID NOT NULL,
    "question_id" UUID,
    "severity" "gaf"."Severity" NOT NULL,
    "text" TEXT NOT NULL,
    "due_date" DATE,
    "status" "gaf"."FindingStatus" NOT NULL DEFAULT 'Open',
    "raised_by" UUID,
    "closed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "findings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaf"."audit_log" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "scheme" "gaf"."Scheme",
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_user_id_key" ON "gaf"."staff"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_email_key" ON "gaf"."staff"("email");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invite_token_key" ON "gaf"."staff"("invite_token");

-- CreateIndex
CREATE UNIQUE INDEX "companies_scheme_name_key" ON "gaf"."companies"("scheme", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ship_types_scheme_code_key" ON "gaf"."ship_types"("scheme", "code");

-- CreateIndex
CREATE UNIQUE INDEX "audit_types_scheme_code_key" ON "gaf"."audit_types"("scheme", "code");

-- CreateIndex
CREATE INDEX "vessels_company_id_idx" ON "gaf"."vessels"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "vessels_scheme_ref_key" ON "gaf"."vessels"("scheme", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "sections_scheme_scope_type_code_key" ON "gaf"."sections"("scheme", "scope", "type", "code");

-- CreateIndex
CREATE UNIQUE INDEX "elements_scheme_scope_type_code_key" ON "gaf"."elements"("scheme", "scope", "type", "code");

-- CreateIndex
CREATE INDEX "questions_element_id_idx" ON "gaf"."questions"("element_id");

-- CreateIndex
CREATE UNIQUE INDEX "questions_scheme_key_key" ON "gaf"."questions"("scheme", "key");

-- CreateIndex
CREATE UNIQUE INDEX "checklists_scheme_key_version_key" ON "gaf"."checklists"("scheme", "key", "version");

-- CreateIndex
CREATE UNIQUE INDEX "checklist_items_checklist_id_position_key" ON "gaf"."checklist_items"("checklist_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "audits_ref_key" ON "gaf"."audits"("ref");

-- CreateIndex
CREATE INDEX "audits_scheme_status_idx" ON "gaf"."audits"("scheme", "status");

-- CreateIndex
CREATE INDEX "audits_auditor_user_id_idx" ON "gaf"."audits"("auditor_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "engines_audit_id_position_key" ON "gaf"."engines"("audit_id", "position");

-- CreateIndex
CREATE INDEX "findings_scheme_status_idx" ON "gaf"."findings"("scheme", "status");

-- CreateIndex
CREATE INDEX "audit_log_entity_entity_id_idx" ON "gaf"."audit_log"("entity", "entity_id");

-- AddForeignKey
ALTER TABLE "gaf"."vessels" ADD CONSTRAINT "vessels_ship_type_id_fkey" FOREIGN KEY ("ship_type_id") REFERENCES "gaf"."ship_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."vessels" ADD CONSTRAINT "vessels_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "gaf"."companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."elements" ADD CONSTRAINT "elements_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "gaf"."sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."questions" ADD CONSTRAINT "questions_element_id_fkey" FOREIGN KEY ("element_id") REFERENCES "gaf"."elements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."checklist_items" ADD CONSTRAINT "checklist_items_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "gaf"."checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."checklist_items" ADD CONSTRAINT "checklist_items_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "gaf"."questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."checklist_limits" ADD CONSTRAINT "checklist_limits_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "gaf"."checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."checklist_limits" ADD CONSTRAINT "checklist_limits_element_id_fkey" FOREIGN KEY ("element_id") REFERENCES "gaf"."elements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."assignments" ADD CONSTRAINT "assignments_ship_type_id_fkey" FOREIGN KEY ("ship_type_id") REFERENCES "gaf"."ship_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."assignments" ADD CONSTRAINT "assignments_audit_type_id_fkey" FOREIGN KEY ("audit_type_id") REFERENCES "gaf"."audit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."assignments" ADD CONSTRAINT "assignments_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "gaf"."checklists"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."audits" ADD CONSTRAINT "audits_vessel_id_fkey" FOREIGN KEY ("vessel_id") REFERENCES "gaf"."vessels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."audits" ADD CONSTRAINT "audits_audit_type_id_fkey" FOREIGN KEY ("audit_type_id") REFERENCES "gaf"."audit_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."audits" ADD CONSTRAINT "audits_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "gaf"."checklists"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."answers" ADD CONSTRAINT "answers_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "gaf"."audits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."answers" ADD CONSTRAINT "answers_checklist_id_question_id_fkey" FOREIGN KEY ("checklist_id", "question_id") REFERENCES "gaf"."checklist_items"("checklist_id", "question_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."engines" ADD CONSTRAINT "engines_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "gaf"."audits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaf"."findings" ADD CONSTRAINT "findings_audit_id_fkey" FOREIGN KEY ("audit_id") REFERENCES "gaf"."audits"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------------------------------
-- Rules Prisma cannot express. Written by hand; keep them when the schema changes.
-- Every name is qualified with "gaf", so they work whatever schema a connection starts in.
-- ---------------------------------------------------------------------------------------------------

-- Emails are stored in lower case; the platform has exactly one administrator.
ALTER TABLE "gaf"."staff" ADD CONSTRAINT "staff_email_lower" CHECK ("email" = lower("email"));
CREATE UNIQUE INDEX "staff_one_admin" ON "gaf"."staff" ((true)) WHERE 'admin' = ANY ("roles");

-- Points and limits are never negative, and a minimum never exceeds its maximum.
ALTER TABLE "gaf"."checklist_limits" ADD CONSTRAINT "checklist_limits_range" CHECK ("min_points" >= 0 AND "min_points" <= "max_points");
ALTER TABLE "gaf"."questions" ADD CONSTRAINT "questions_points" CHECK ("points" IS NULL OR "points" >= 0);

-- The audit log is add-only.
CREATE FUNCTION "gaf".audit_log_add_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log rows cannot be changed or removed';
END $$;
CREATE TRIGGER audit_log_add_only BEFORE UPDATE OR DELETE ON "gaf"."audit_log"
  FOR EACH ROW EXECUTE FUNCTION "gaf".audit_log_add_only();

-- A published checklist version cannot change. The only allowed change is Published -> Retired.
CREATE FUNCTION "gaf".checklist_locked() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'Draft' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."status" = 'Published' AND NEW."status" = 'Retired'
     AND (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'checklist % version % is % and cannot be changed', OLD."key", OLD."version", OLD."status";
END $$;
CREATE TRIGGER checklists_locked BEFORE UPDATE OR DELETE ON "gaf"."checklists"
  FOR EACH ROW EXECUTE FUNCTION "gaf".checklist_locked();

-- Items and limits follow their checklist: only a Draft version can gain, change or lose them.
CREATE FUNCTION "gaf".checklist_part_locked() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD."checklist_id" ELSE NEW."checklist_id" END;
  st  text;
BEGIN
  SELECT "status"::text INTO st FROM "gaf"."checklists" WHERE "id" = cid;
  IF st IS NOT NULL AND st <> 'Draft' THEN
    RAISE EXCEPTION 'checklist is % and its % cannot be changed', st, TG_TABLE_NAME;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER checklist_items_locked BEFORE INSERT OR UPDATE OR DELETE ON "gaf"."checklist_items"
  FOR EACH ROW EXECUTE FUNCTION "gaf".checklist_part_locked();
CREATE TRIGGER checklist_limits_locked BEFORE INSERT OR UPDATE OR DELETE ON "gaf"."checklist_limits"
  FOR EACH ROW EXECUTE FUNCTION "gaf".checklist_part_locked();
