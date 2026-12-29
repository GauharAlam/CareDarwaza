-- Hospitals whose source row has no coordinates are placed at the centre of
-- their PIN code area. The flag lets the app avoid presenting that as precise.
ALTER TABLE "facilities"
  ADD COLUMN "location_approximate" BOOLEAN NOT NULL DEFAULT false;

-- "108" (the national ambulance line) was stored whenever the source had no
-- phone number. Missing numbers are now NULL.
ALTER TABLE "facilities" ALTER COLUMN "phone" DROP NOT NULL;
UPDATE "facilities" SET "phone" = NULL WHERE "phone" = '108';
