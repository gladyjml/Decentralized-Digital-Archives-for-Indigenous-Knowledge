(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-HASH u101)
(define-constant ERR-INVALID-TITLE u102)
(define-constant ERR-INVALID-DESCRIPTION u103)
(define-constant ERR-INVALID-CATEGORY u104)
(define-constant ERR-ENTRY-ALREADY-EXISTS u105)
(define-constant ERR-ENTRY-NOT-FOUND u106)
(define-constant ERR-INVALID-TIMESTAMP u107)
(define-constant ERR-INVALID-ACCESS-LEVEL u108)
(define-constant ERR-MAX-ENTRIES-EXCEEDED u109)
(define-constant ERR-INVALID-ARCHIVE-ID u110)

(define-data-var next-entry-id uint u0)
(define-data-var max-entries uint u10000)
(define-data-var authority-contract (optional principal) none)

(define-map knowledge-entries
  uint
  {
    archive-id: uint,
    content-hash: (buff 32),
    title: (string-utf8 100),
    description: (string-utf8 500),
    category: (string-utf8 50),
    creator: principal,
    timestamp: uint,
    access-level: (string-utf8 20),
    is-active: bool
  }
)

(define-map entries-by-hash
  (buff 32)
  uint)

(define-map entry-access-count
  uint
  uint)

(define-read-only (get-entry (entry-id uint))
  (map-get? knowledge-entries entry-id)
)

(define-read-only (get-entry-id-by-hash (content-hash (buff 32)))
  (map-get? entries-by-hash content-hash)
)

(define-read-only (get-access-count (entry-id uint))
  (ok (default-to u0 (map-get? entry-access-count entry-id)))
)

(define-read-only (is-entry-registered (content-hash (buff 32)))
  (is-some (map-get? entries-by-hash content-hash))
)

(define-private (validate-hash (content-hash (buff 32)))
  (if (> (len content-hash) u0)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-title (title (string-utf8 100)))
  (if (and (> (len title) u0) (<= (len title) u100))
      (ok true)
      (err ERR-INVALID-TITLE))
)

(define-private (validate-description (description (string-utf8 500)))
  (if (<= (len description) u500)
      (ok true)
      (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-category (category (string-utf8 50)))
  (if (or (is-eq category "story") (is-eq category "medicine") (is-eq category "language") (is-eq category "artifact"))
      (ok true)
      (err ERR-INVALID-CATEGORY))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-access-level (level (string-utf8 20)))
  (if (or (is-eq level "public") (is-eq level "restricted") (is-eq level "private"))
      (ok true)
      (err ERR-INVALID-ACCESS-LEVEL))
)

(define-private (validate-archive-id (archive-id uint))
  (if (> archive-id u0)
      (ok true)
      (err ERR-INVALID-ARCHIVE-ID))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (asserts! (not (is-eq contract-principal 'SP000000000000000000002Q6VF78)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-none (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (create-entry
  (archive-id uint)
  (content-hash (buff 32))
  (title (string-utf8 100))
  (description (string-utf8 500))
  (category (string-utf8 50))
  (access-level (string-utf8 20))
)
  (let (
        (entry-id (var-get next-entry-id))
        (max-entries-allowed (var-get max-entries))
      )
    (asserts! (< entry-id max-entries-allowed) (err ERR-MAX-ENTRIES-EXCEEDED))
    (try! (validate-archive-id archive-id))
    (try! (validate-hash content-hash))
    (try! (validate-title title))
    (try! (validate-description description))
    (try! (validate-category category))
    (try! (validate-access-level access-level))
    (asserts! (is-none (map-get? entries-by-hash content-hash)) (err ERR-ENTRY-ALREADY-EXISTS))
    (asserts! (is-some (var-get authority-contract)) (err ERR-NOT-AUTHORIZED))
    (map-set knowledge-entries entry-id
      {
        archive-id: archive-id,
        content-hash: content-hash,
        title: title,
        description: description,
        category: category,
        creator: tx-sender,
        timestamp: block-height,
        access-level: access-level,
        is-active: true
      }
    )
    (map-set entries-by-hash content-hash entry-id)
    (map-set entry-access-count entry-id u0)
    (var-set next-entry-id (+ entry-id u1))
    (print { event: "entry-created", id: entry-id })
    (ok entry-id)
  )
)

(define-public (update-entry
  (entry-id uint)
  (title (string-utf8 100))
  (description (string-utf8 500))
  (access-level (string-utf8 20))
)
  (let ((entry (map-get? knowledge-entries entry-id)))
    (match entry
      e
        (begin
          (asserts! (is-eq (get creator e) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-title title))
          (try! (validate-description description))
          (try! (validate-access-level access-level))
          (map-set knowledge-entries entry-id
            {
              archive-id: (get archive-id e),
              content-hash: (get content-hash e),
              title: title,
              description: description,
              category: (get category e),
              creator: (get creator e),
              timestamp: block-height,
              access-level: access-level,
              is-active: (get is-active e)
            }
          )
          (print { event: "entry-updated", id: entry-id })
          (ok true)
        )
      (err ERR-ENTRY-NOT-FOUND)
    )
  )
)

(define-public (deactivate-entry (entry-id uint))
  (let ((entry (map-get? knowledge-entries entry-id)))
    (match entry
      e
        (begin
          (asserts! (is-eq (get creator e) tx-sender) (err ERR-NOT-AUTHORIZED))
          (map-set knowledge-entries entry-id
            (merge e { is-active: false })
          )
          (print { event: "entry-deactivated", id: entry-id })
          (ok true)
        )
      (err ERR-ENTRY-NOT-FOUND)
    )
  )
)

(define-public (increment-access-count (entry-id uint))
  (let ((entry (map-get? knowledge-entries entry-id)))
    (match entry
      e
        (begin
          (asserts! (get is-active e) (err ERR-ENTRY-NOT-FOUND))
          (map-set entry-access-count entry-id
            (+ (default-to u0 (map-get? entry-access-count entry-id)) u1)
          )
          (print { event: "access-count-incremented", id: entry-id })
          (ok true)
        )
      (err ERR-ENTRY-NOT-FOUND)
    )
  )
)

(define-public (get-entry-count)
  (ok (var-get next-entry-id))
)