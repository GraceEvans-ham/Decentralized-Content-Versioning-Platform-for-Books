;; book-registry.clar

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-MAX-CONTRIBUTORS u101)
(define-constant ERR-INVALID-ROYALTY-RATE u102)
(define-constant ERR-INVALID-UPDATE-CYCLE u103)
(define-constant ERR-INVALID-PENALTY-RATE u104)
(define-constant ERR-INVALID-VOTING-THRESHOLD u105)
(define-constant ERR-BOOK-ALREADY-EXISTS u106)
(define-constant ERR-BOOK-NOT-FOUND u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-MIN-SHARE u110)
(define-constant ERR-INVALID-MAX_PRICE u111)
(define-constant ERR-BOOK-UPDATE-NOT-ALLOWED u112)
(define-constant ERR-INVALID-UPDATE-PARAM u113)
(define-constant ERR-MAX-BOOKS-EXCEEDED u114)
(define-constant ERR-INVALID-BOOK-TYPE u115)
(define-constant ERR-INVALID-INTEREST-RATE u116)
(define-constant ERR-INVALID-REVIEW-PERIOD u117)
(define-constant ERR-INVALID-PUBLISH-LOCATION u118)
(define-constant ERR-INVALID-CURRENCY u119)
(define-constant ERR-INVALID-STATUS u120)

(define-data-var next-book-id uint u0)
(define-data-var max-books uint u1000)
(define-data-var creation-fee uint u1000)
(define-data-var authority-contract (optional principal) none)

(define-map books
  uint
  {
    title: (string-utf8 100),
    max-contributors: uint,
    royalty-rate: uint,
    update-cycle: uint,
    penalty-rate: uint,
    voting-threshold: uint,
    timestamp: uint,
    creator: principal,
    book-type: (string-utf8 50),
    interest-rate: uint,
    review-period: uint,
    publish-location: (string-utf8 100),
    currency: (string-utf8 20),
    status: bool,
    min-share: uint,
    max-price: uint
  }
)

(define-map books-by-title
  (string-utf8 100)
  uint)

(define-map book-updates
  uint
  {
    update-title: (string-utf8 100),
    update-max-contributors: uint,
    update-royalty-rate: uint,
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-book (id uint))
  (map-get? books id)
)

(define-read-only (get-book-updates (id uint))
  (map-get? book-updates id)
)

(define-read-only (is-book-registered (title (string-utf8 100)))
  (is-some (map-get? books-by-title title))
)

(define-private (validate-title (title (string-utf8 100)))
  (if (and (> (len title) u0) (<= (len title) u100))
      (ok true)
      (err ERR-INVALID-UPDATE-PARAM))
)

(define-private (validate-max-contributors (contributors uint))
  (if (and (> contributors u0) (<= contributors u50))
      (ok true)
      (err ERR-INVALID-MAX-CONTRIBUTORS))
)

(define-private (validate-royalty-rate (rate uint))
  (if (> rate u0)
      (ok true)
      (err ERR-INVALID-ROYALTY-RATE))
)

(define-private (validate-update-cycle (cycle uint))
  (if (> cycle u0)
      (ok true)
      (err ERR-INVALID-UPDATE-CYCLE))
)

(define-private (validate-penalty-rate (rate uint))
  (if (<= rate u100)
      (ok true)
      (err ERR-INVALID-PENALTY-RATE))
)

(define-private (validate-voting-threshold (threshold uint))
  (if (and (> threshold u0) (<= threshold u100))
      (ok true)
      (err ERR-INVALID-VOTING-THRESHOLD))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-book-type (type (string-utf8 50)))
  (if (or (is-eq type "fiction") (is-eq type "non-fiction") (is-eq type "technical"))
      (ok true)
      (err ERR-INVALID-BOOK-TYPE))
)

(define-private (validate-interest-rate (rate uint))
  (if (<= rate u20)
      (ok true)
      (err ERR-INVALID-INTEREST-RATE))
)

(define-private (validate-review-period (period uint))
  (if (<= period u30)
      (ok true)
      (err ERR-INVALID-REVIEW-PERIOD))
)

(define-private (validate-publish-location (loc (string-utf8 100)))
  (if (and (> (len loc) u0) (<= (len loc) u100))
      (ok true)
      (err ERR-INVALID-PUBLISH-LOCATION))
)

(define-private (validate-currency (cur (string-utf8 20)))
  (if (or (is-eq cur "STX") (is-eq cur "USD") (is-eq cur "BTC"))
      (ok true)
      (err ERR-INVALID-CURRENCY))
)

(define-private (validate-min-share (min uint))
  (if (> min u0)
      (ok true)
      (err ERR-INVALID-MIN-SHARE))
)

(define-private (validate-max-price (max uint))
  (if (> max u0)
      (ok true)
      (err ERR-INVALID-MAX_PRICE))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-books (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-MAX-BOOKS-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-books new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (create-book
  (book-title (string-utf8 100))
  (max-contributors uint)
  (royalty-rate uint)
  (update-cycle uint)
  (penalty-rate uint)
  (voting-threshold uint)
  (book-type (string-utf8 50))
  (interest-rate uint)
  (review-period uint)
  (publish-location (string-utf8 100))
  (currency (string-utf8 20))
  (min-share uint)
  (max-price uint)
)
  (let (
        (next-id (var-get next-book-id))
        (current-max (var-get max-books))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-BOOKS-EXCEEDED))
    (try! (validate-title book-title))
    (try! (validate-max-contributors max-contributors))
    (try! (validate-royalty-rate royalty-rate))
    (try! (validate-update-cycle update-cycle))
    (try! (validate-penalty-rate penalty-rate))
    (try! (validate-voting-threshold voting-threshold))
    (try! (validate-book-type book-type))
    (try! (validate-interest-rate interest-rate))
    (try! (validate-review-period review-period))
    (try! (validate-publish-location publish-location))
    (try! (validate-currency currency))
    (try! (validate-min-share min-share))
    (try! (validate-max-price max-price))
    (asserts! (is-none (map-get? books-by-title book-title)) (err ERR-BOOK-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
    )
    (map-set books next-id
      {
        title: book-title,
        max-contributors: max-contributors,
        royalty-rate: royalty-rate,
        update-cycle: update-cycle,
        penalty-rate: penalty-rate,
        voting-threshold: voting-threshold,
        timestamp: block-height,
        creator: tx-sender,
        book-type: book-type,
        interest-rate: interest-rate,
        review-period: review-period,
        publish-location: publish-location,
        currency: currency,
        status: true,
        min-share: min-share,
        max-price: max-price
      }
    )
    (map-set books-by-title book-title next-id)
    (var-set next-book-id (+ next-id u1))
    (print { event: "book-created", id: next-id })
    (ok next-id)
  )
)

(define-public (update-book
  (book-id uint)
  (update-title (string-utf8 100))
  (update-max-contributors uint)
  (update-royalty-rate uint)
)
  (let ((book (map-get? books book-id)))
    (match book
      b
        (begin
          (asserts! (is-eq (get creator b) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-title update-title))
          (try! (validate-max-contributors update-max-contributors))
          (try! (validate-royalty-rate update-royalty-rate))
          (let ((existing (map-get? books-by-title update-title)))
            (match existing
              existing-id
                (asserts! (is-eq existing-id book-id) (err ERR-BOOK-ALREADY-EXISTS))
              (begin true)
            )
          )
          (let ((old-title (get title b)))
            (if (is-eq old-title update-title)
                (ok true)
                (begin
                  (map-delete books-by-title old-title)
                  (map-set books-by-title update-title book-id)
                  (ok true)
                )
            )
          )
          (map-set books book-id
            {
              title: update-title,
              max-contributors: update-max-contributors,
              royalty-rate: update-royalty-rate,
              update-cycle: (get update-cycle b),
              penalty-rate: (get penalty-rate b),
              voting-threshold: (get voting-threshold b),
              timestamp: block-height,
              creator: (get creator b),
              book-type: (get book-type b),
              interest-rate: (get interest-rate b),
              review-period: (get review-period b),
              publish-location: (get publish-location b),
              currency: (get currency b),
              status: (get status b),
              min-share: (get min-share b),
              max-price: (get max-price b)
            }
          )
          (map-set book-updates book-id
            {
              update-title: update-title,
              update-max-contributors: update-max-contributors,
              update-royalty-rate: update-royalty-rate,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "book-updated", id: book-id })
          (ok true)
        )
      (err ERR-BOOK-NOT-FOUND)
    )
  )
)

(define-public (get-book-count)
  (ok (var-get next-book-id))
)

(define-public (check-book-existence (title (string-utf8 100)))
  (ok (is-book-registered title))
)