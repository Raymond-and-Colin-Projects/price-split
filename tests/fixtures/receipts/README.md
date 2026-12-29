# Receipt OCR Test Fixtures

EXIF-scrubbed JPEG receipt samples for manual and integration testing of `ReceiptScanner` (`components/receipt-scanner.tsx`) and `POST /api/receipts/parse`.

All camera, GPS, timestamp, software, and trailing Apple MPF/HDR metadata segments have been stripped (retaining only a single synthetic `Orientation` EXIF tag so viewers render them upright).

| File | Scenario | Printed Subtotal | Printed Tax | Printed Total |
| :--- | :--- | ---: | ---: | ---: |
| `receipt-1.jpeg` | Multi-quantity pizzas + heavy shadow | `$152.05` | `$11.17` | `$163.22` |
| `receipt-2.jpeg` | Half-and-half modifiers & toppings (Colony Grill) | `$113.00` | `$8.29` | `$121.29` |
| `receipt-3.jpeg` | Per-item 20% member discounts (Five Iron Golf) | `$68.00` | `$5.00` | `$73.00` |
