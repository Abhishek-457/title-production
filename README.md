# title-production
AI-native title production system for title teams

## CSV import

Open `/import` from the worklist and paste one order per row using this header:

```csv
property,county,transactionType,buyer,seller,lender,loanAmount,salesPrice,closingDate
```

Property and county are required. Transaction type is `purchase` or `refinance`, amounts are numbers of 0 or more, and closing dates use `YYYY-MM-DD`. Leave optional fields blank. The import creates no orders unless every row is valid.

## Order documents

Open an order to see the document checklist: order package, search package, commitment and closing. Each item shows received or missing. Upload PDF, PNG, JPG or JPEG files up to 10 MB; a matching checklist item becomes received, and received files show their type, size and upload date with preview, download and delete controls. Deleting a file returns the checklist item to missing, and every upload or delete is recorded in activity.

Files are stored beside the order data in `data/titles.json.files`. Set `TITLE_DATA_FILE` to use a different order data file; its companion `.files` directory holds the uploads.
