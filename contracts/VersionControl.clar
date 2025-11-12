;; contracts/version-control.clar
;; BookLedger VersionControl - Immutable Content Versioning System
;; Core contract for tracking book edits with IPFS-linked content hashes

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-BOOK-ID u101)
(define-constant ERR-INVALID-VERSION-ID u102)
(define-constant ERR-INVALID-IPFS-HASH u103)
(define-constant ERR-VERSION-NOT-FOUND u104)
(define-constant ERR-BOOK-NOT-REGISTERED u105)
(define-constant ERR-UNAUTHORIZED-UPDATE u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-MAX-VERSIONS-REACHED u108)
(define-constant ERR-INVALID-METADATA u109)
(define-constant ERR-PROPOSAL-NOT-ACTIVE u110)
(define-constant ERR-PROPOSAL-ALREADY-EXISTS u111)
(define-constant ERR-VOTE-ALREADY-CAST u112)
(define-constant ERR-INSUFFICIENT-VOTES u113)
(define-constant ERR-PROPOSAL-EXPIRED u114)
(define-constant ERR-INVALID-VOTE-VALUE u115)

(define-constant MAX-VERSIONS-PER-BOOK u1000)
(define-constant PROPOSAL-DURATION u144)
(define-constant MIN-APPROVAL-THRESHOLD u51)

(define-data-var version-nonce uint u0)

(define-map book-versions
  uint
  uint
)

(define-map versions
  { book-id: uint, version-id: uint }
  {
    prev-version: (optional uint),
    ipfs-hash: (string-ascii 46),
    timestamp: uint,
    author: principal,
    message: (string-utf8 280),
    metadata: (list 10 { key: (string-ascii 32), value: (string-ascii 128) }),
    finalized: bool
  }
)

(define-map version-proposals
  { book-id: uint, proposal-id: uint }
  {
    version-id: uint,
    ipfs-hash: (string-ascii 46),
    message: (string-utf8 280),
    proposer: principal,
    created-at: uint,
    expires-at: uint,
    yes-votes: uint,
    no-votes: uint,
    executed: bool
  }
)

(define-map proposal-votes
  { proposal-id: uint, voter: principal }
  bool
)

(define-map book-contributors
  uint
  (list 50 principal)
)

(define-map contributor-roles
  { book-id: uint, contributor: principal }
  (string-ascii 32)
)

(define-read-only (get-current-version (book-id uint))
  (map-get? book-versions book-id)
)

(define-read-only (get-version (book-id uint) (version-id uint))
  (map-get? versions { book-id: book-id, version-id: version-id })
)

(define-read-only (get-version-chain (book-id uint) (version-id uint))
  (let (
    (current (get-version book-id version-id))
  )
    (match current
      version (some {
        version-id: version-id,
        ipfs-hash: (get ipfs-hash version),
        author: (get author version),
        timestamp: (get timestamp version),
        prev-version: (get prev-version version)
      })
      none
    )
  )
)

(define-read-only (validate-ipfs-hash (hash (string-ascii 46)))
  (and
    (is-eq (len hash) u46)
    (is-eq (element-at hash u0) "Q")
    (is-eq (element-at hash u1) "m")
  )
)

(define-private (validate-metadata-entry (entry { key: (string-ascii 32), value: (string-ascii 128) }))
  (and
    (> (len (get key entry)) u0)
    (> (len (get value entry)) u0)
  )
)

(define-private (validate-metadata-list (metadata (list 10 { key: (string-ascii 32), value: (string-ascii 128) })))
  (fold and
    (map validate-metadata-entry metadata)
    true
  )
)

(define-public (initialize-book (book-id uint) (initial-hash (string-ascii 46)) (message (string-utf8 280)))
  (let (
    (caller tx-sender)
    (current-version (default-to u0 (get-current-version book-id)))
  )
    (asserts! (is-eq current-version u0) (err ERR-BOOK-NOT-REGISTERED))
    (try! (validate-ipfs-hash initial-hash))
    (asserts! (<= (len message) u280) (err ERR-INVALID-METADATA))
    (map-set versions
      { book-id: book-id, version-id: u0 }
      {
        prev-version: none,
        ipfs-hash: initial-hash,
        timestamp: block-height,
        author: caller,
        message: message,
        metadata: (list),
        finalized: true
      }
    )
    (map-set book-versions book-id u1)
    (var-set version-nonce (+ (var-get version-nonce) u1))
    (ok u0)
  )
)

(define-public (propose-version
  (book-id uint)
  (ipfs-hash (string-ascii 46))
  (message (string-utf8 280))
  (metadata (list 10 { key: (string-ascii 32), value: (string-ascii 128) }))
)
  (let (
    (caller tx-sender)
    (current-version (unwrap! (get-current-version book-id) (err ERR-INVALID-BOOK-ID)))
    (proposal-id (var-get version-nonce))
    (expires-at (+ block-height PROPOSAL-DURATION))
  )
    (asserts! (> current-version u0) (err ERR-BOOK-NOT-REGISTERED))
    (try! (validate-ipfs-hash ipfs-hash))
    (asserts! (<= (len message) u280) (err ERR-INVALID-METADATA))
    (asserts! (validate-metadata-list metadata) (err ERR-INVALID-METADATA))
    (asserts! (is-none (map-get? version-proposals { book-id: book-id, proposal-id: proposal-id })) (err ERR-PROPOSAL-ALREADY-EXISTS))
    (map-set version-proposals
      { book-id: book-id, proposal-id: proposal-id }
      {
        version-id: current-version,
        ipfs-hash: ipfs-hash,
        message: message,
        proposer: caller,
        created-at: block-height,
        expires-at: expires-at,
        yes-votes: u0,
        no-votes: u0,
        executed: false
      }
    )
    (map-set proposal-votes { proposal-id: proposal-id, voter: caller } true)
    (var-set version-nonce (+ proposal-id u1))
    (ok proposal-id)
  )
)

(define-public (vote-on-proposal (book-id uint) (proposal-id uint) (approve bool))
  (let (
    (caller tx-sender)
    (proposal (unwrap! (map-get? version-proposals { book-id: book-id, proposal-id: proposal-id }) (err ERR-PROPOSAL-NOT-ACTIVE)))
    (already-voted (map-get? proposal-votes { proposal-id: proposal-id, voter: caller }))
  )
    (asserts! (not (get executed proposal)) (err ERR-PROPOSAL-NOT-ACTIVE))
    (asserts! (<= block-height (get expires-at proposal)) (err ERR-PROPOSAL-EXPIRED))
    (asserts! (is-none already-voted) (err ERR-VOTE-ALREADY-CAST))
    (map-set proposal-votes { proposal-id: proposal-id, voter: caller } approve)
    (if approve
      (map-set version-proposals { book-id: book-id, proposal-id: proposal-id }
        (merge proposal { yes-votes: (+ (get yes-votes proposal) u1) })
      )
      (map-set version-proposals { book-id: book-id, proposal-id: proposal-id }
        (merge proposal { no-votes: (+ (get no-votes proposal) u1) })
      )
    )
    (ok true)
  )
)

(define-public (execute-proposal (book-id uint) (proposal-id uint))
  (let (
    (proposal (unwrap! (map-get? version-proposals { book-id: book-id, proposal-id: proposal-id }) (err ERR-PROPOSAL-NOT-ACTIVE)))
    (current-version (unwrap! (get-current-version book-id) (err ERR-INVALID-BOOK-ID)))
    (total-votes (+ (get yes-votes proposal) (get no-votes proposal)))
    (approval-ratio (if (> total-votes u0) (/ (* (get yes-votes proposal) u100) total-votes) u0))
  )
    (asserts! (not (get executed proposal)) (err ERR-PROPOSAL-NOT-ACTIVE))
    (asserts! (> block-height (get expires-at proposal)) (err ERR-PROPOSAL-NOT-ACTIVE))
    (asserts! (>= approval-ratio MIN-APPROVAL-THRESHOLD) (err ERR-INSUFFICIENT-VOTES))
    (map-set versions
      { book-id: book-id, version-id: current-version }
      {
        prev-version: (some (- current-version u1)),
        ipfs-hash: (get ipfs-hash proposal),
        timestamp: block-height,
        author: (get proposer proposal),
        message: (get message proposal),
        metadata: (list),
        finalized: true
      }
    )
    (map-set book-versions book-id (+ current-version u1))
    (map-set version-proposals { book-id: book-id, proposal-id: proposal-id }
      (merge proposal { executed: true })
    )
    (ok current-version)
  )
)

(define-public (add-contributor (book-id uint) (contributor principal) (role (string-ascii 32)))
  (let (
    (caller tx-sender)
    (current-version (unwrap! (get-current-version book-id) (err ERR-INVALID-BOOK-ID)))
    (existing-role (map-get? contributor-roles { book-id: book-id, contributor: contributor }))
  )
    (asserts! (> current-version u0) (err ERR-BOOK-NOT-REGISTERED))
    (asserts! (or (is-eq caller contributor) (is-some (map-get? contributor-roles { book-id: book-id, contributor: caller }))) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none existing-role) (err ERR-UNAUTHORIZED-UPDATE))
    (map-set contributor-roles { book-id: book-id, contributor: contributor } role)
    (ok true)
  )
)

(define-read-only (get-contributors (book-id uint))
  (let (
    (contributors (default-to (list) (map-get? book-contributors book-id)))
  )
    (ok contributors)
  )
)

(define-read-only (get-proposal (book-id uint) (proposal-id uint))
  (map-get? version-proposals { book-id: book-id, proposal-id: proposal-id })
)

(define-read-only (has-voted (proposal-id uint) (voter principal))
  (map-get? proposal-votes { proposal-id: proposal-id, voter: voter })
)