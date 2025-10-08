(define-constant ERR_NOT_AUTHORIZED u100)
(define-constant ERR_CONTRACT_EXISTS u101)
(define-constant ERR_INVALID_ID u102)
(define-constant ERR_INVALID_TITLE u103)
(define-constant ERR_INVALID_BUDGET u104)
(define-constant ERR_INVALID_CONTRACTOR u105)
(define-constant ERR_INVALID_STATUS u106)
(define-constant ERR_NOT_ADMIN u107)
(define-constant ERR_INVALID_TIMESTAMP u108)
(define-constant ERR_INVALID_AUTHORITY u109)
(define-constant ERR_MAX_CONTRACTS_EXCEEDED u110)

(define-data-var contract-counter uint u0)
(define-data-var max-contracts uint u10000)
(define-data-var authority-contract (optional principal) none)
(define-data-var admin principal tx-sender)

(define-map contracts
  { contract-id: uint }
  {
    title: (string-utf8 100),
    contractor: principal,
    budget: uint,
    created-at: uint,
    status: (string-utf8 20),
    description: (string-utf8 500),
    last-updated: uint
  }
)

(define-map contract-updates
  { contract-id: uint }
  {
    update-title: (string-utf8 100),
    update-budget: uint,
    update-status: (string-utf8 20),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-contract (contract-id uint))
  (map-get? contracts { contract-id: contract-id })
)

(define-read-only (get-contract-update (contract-id uint))
  (map-get? contract-updates { contract-id: contract-id })
)

(define-read-only (get-contract-count)
  (ok (var-get contract-counter))
)

(define-read-only (is-contract-registered (contract-id uint))
  (is-some (map-get? contracts { contract-id: contract-id }))
)

(define-private (validate-title (title (string-utf8 100)))
  (if (and (> (len title) u0) (<= (len title) u100))
    (ok true)
    (err ERR_INVALID_TITLE))
)

(define-private (validate-budget (budget uint))
  (if (> budget u0)
    (ok true)
    (err ERR_INVALID_BUDGET))
)

(define-private (validate-contractor (contractor principal))
  (if (not (is-eq contractor 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR_INVALID_CONTRACTOR))
)

(define-private (validate-status (status (string-utf8 20)))
  (if (or (is-eq status "active") (is-eq status "completed") (is-eq status "disputed") (is-eq status "cancelled"))
    (ok true)
    (err ERR_INVALID_STATUS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR_INVALID_TIMESTAMP))
)

(define-private (validate-admin (caller principal))
  (if (is-eq caller (var-get admin))
    (ok true)
    (err ERR_NOT_ADMIN))
)

(define-private (validate-authority (authority principal))
  (if (not (is-eq authority 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR_INVALID_AUTHORITY))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-admin tx-sender))
    (try! (validate-authority contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR_INVALID_AUTHORITY))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-contracts (new-max uint))
  (begin
    (try! (validate-admin tx-sender))
    (asserts! (> new-max u0) (err ERR_INVALID_BUDGET))
    (var-set max-contracts new-max)
    (ok true)
  )
)

(define-public (register-contract (title (string-utf8 100)) (contractor principal) (budget uint) (description (string-utf8 500)))
  (let
    (
      (contract-id (+ (var-get contract-counter) u1))
      (authority (var-get authority-contract))
    )
    (asserts! (< contract-id (var-get max-contracts)) (err ERR_MAX_CONTRACTS_EXCEEDED))
    (try! (validate-title title))
    (try! (validate-budget budget))
    (try! (validate-contractor contractor))
    (asserts! (is-some authority) (err ERR_INVALID_AUTHORITY))
    (asserts! (is-none (map-get? contracts { contract-id: contract-id })) (err ERR_CONTRACT_EXISTS))
    (map-set contracts
      { contract-id: contract-id }
      {
        title: title,
        contractor: contractor,
        budget: budget,
        created-at: block-height,
        status: "active",
        description: description,
        last-updated: block-height
      }
    )
    (var-set contract-counter contract-id)
    (print { event: "contract-registered", id: contract-id })
    (ok contract-id)
  )
)

(define-public (update-contract (contract-id uint) (update-title (string-utf8 100)) (update-budget uint) (update-status (string-utf8 20)))
  (let
    (
      (contract (map-get? contracts { contract-id: contract-id }))
    )
    (match contract
      c
      (begin
        (asserts! (is-eq (get contractor c) tx-sender) (err ERR_NOT_AUTHORIZED))
        (try! (validate-title update-title))
        (try! (validate-budget update-budget))
        (try! (validate-status update-status))
        (map-set contracts
          { contract-id: contract-id }
          {
            title: update-title,
            contractor: (get contractor c),
            budget: update-budget,
            created-at: (get created-at c),
            status: update-status,
            description: (get description c),
            last-updated: block-height
          }
        )
        (map-set contract-updates
          { contract-id: contract-id }
          {
            update-title: update-title,
            update-budget: update-budget,
            update-status: update-status,
            update-timestamp: block-height,
            updater: tx-sender
          }
        )
        (print { event: "contract-updated", id: contract-id })
        (ok true)
      )
      (err ERR_INVALID_ID)
    )
  )
)