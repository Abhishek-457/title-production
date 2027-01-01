# title-production
AI-native title production system for title teams

## CSV import

Open `/import` from the worklist and paste one order per row using this header:

```csv
property,county,transactionType,buyer,seller,lender,loanAmount,salesPrice,closingDate
```

Property and county are required. Transaction type is `purchase` or `refinance`, amounts are numbers of 0 or more, and closing dates use `YYYY-MM-DD`. Leave optional fields blank. The import creates no orders unless every row is valid.

## Order documents

Open an order to see one document checklist: the four required packet items (order package, search package, commitment and closing) plus any added documents. Each item shows received or missing. Upload PDF, PNG, JPG or JPEG files up to 10 MB, or leave the file blank to add a missing document; a matching item becomes received, and received files show their type, size and upload date with preview, download and delete controls. Deleting a file returns the item to missing, and every upload or delete is recorded in activity. The worklist missing-document count matches the checklist.

Files are stored beside the order data in `data/titles.json.files`. Set `TITLE_DATA_FILE` to use a different order data file; its companion `.files` directory holds the uploads.

## AI document extraction

Open a title order and add a document with its text (paste it or choose a `.txt` file). Select **Extract with AI** to have the configured model return order fields with a source snippet, page and confidence. Each field can be accepted into the order or rejected; the order changes only for accepted fields, and every extraction and decision is recorded in the order activity with the document id and model.

Configure the model with `TITLE_AI_MODEL` and `TITLE_AI_BASE_URL` plus `TITLE_AI_API_KEY` (or `FIREWORKS_API_KEY`, which defaults the URL to `https://api.fireworks.ai/inference/v1`), or set the model URL and name at runtime:

```sh
curl -X POST http://127.0.0.1:43911/api/model-config \
  -H 'content-type: application/json' \
  -d '{"baseUrl":"https://api.fireworks.ai/inference/v1","model":"accounts/fireworks/models/llama-v3p3-70b-instruct"}'
```

The model endpoint must accept OpenAI-compatible `POST <baseUrl>/chat/completions` requests. When no model is configured or the call fails, extraction answers with a clear error and leaves the order unchanged.
