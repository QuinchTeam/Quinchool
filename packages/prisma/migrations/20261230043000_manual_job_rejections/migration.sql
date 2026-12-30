UPDATE "scraped_job"
SET "classification" = 'POTENTIAL',
    "reviewReasons" = array_remove("reviewReasons", 'The listing does not describe a coding role.')
WHERE "classification" = 'REJECTED' AND NOT "isManualClassification";
