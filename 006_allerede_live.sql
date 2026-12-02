-- =====================================================================
-- Opdatering 006: Marker et site som "allerede live"
--
-- Kør hele filen i Supabase → SQL Editor (én gang, på den database der
-- allerede kører). Den er sikker at køre igen og ændrer ikke eksisterende data.
-- Nye installationer skal ikke bruge den: der indeholder schema.sql allerede alt.
-- =====================================================================

alter table public.sites add column if not exists already_live boolean not null default false;
