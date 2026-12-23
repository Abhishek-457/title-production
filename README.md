# title-production
AI-native title production system for title teams

## CSV import

Open `/import` from the worklist and paste one order per row using this header:

```csv
property,county,transactionType,buyer,seller,lender,loanAmount,salesPrice,closingDate
```

Property and county are required. Transaction type is `purchase` or `refinance`, amounts are numbers of 0 or more, and closing dates use `YYYY-MM-DD`. Leave optional fields blank. The import creates no orders unless every row is valid.
