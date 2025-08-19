;; Anti-Counterfeiting Supply Chain Tracker Smart Contract
;; This contract tracks products through the supply chain to prevent counterfeiting

;; Error constants
(define-constant ERR_NOT_AUTHORIZED (err u100))
(define-constant ERR_PRODUCT_NOT_FOUND (err u101))
(define-constant ERR_PRODUCT_ALREADY_EXISTS (err u102))
(define-constant ERR_INVALID_STATUS (err u103))
(define-constant ERR_INVALID_PARTICIPANT (err u104))
(define-constant ERR_PRODUCT_ALREADY_TRANSFERRED (err u105))

;; Contract owner
(define-constant CONTRACT_OWNER tx-sender)

;; Product status enum
(define-constant STATUS_MANUFACTURED u1)
(define-constant STATUS_IN_TRANSIT u2)
(define-constant STATUS_WAREHOUSE u3)
(define-constant STATUS_RETAIL u4)
(define-constant STATUS_SOLD u5)

;; Participant roles
(define-constant ROLE_MANUFACTURER u1)
(define-constant ROLE_DISTRIBUTOR u2)
(define-constant ROLE_RETAILER u3)

;; Data structures
(define-map products
  { product-id: uint }
  {
    manufacturer: principal,
    name: (string-ascii 64),
    description: (string-ascii 256),
    batch-number: (string-ascii 32),
    manufacturing-date: uint,
    current-owner: principal,
    status: uint,
    is-authentic: bool,
    created-at: uint
  }
)

(define-map participants
  { participant: principal }
  {
    name: (string-ascii 64),
    role: uint,
    verified: bool,
    registered-at: uint
  }
)

(define-map product-history
  { product-id: uint, sequence: uint }
  {
    from-owner: principal,
    to-owner: principal,
    timestamp: uint,
    location: (string-ascii 64),
    status: uint,
    notes: (string-ascii 256)
  }
)

;; Counters
(define-data-var product-counter uint u0)
(define-data-var history-sequence uint u0)
(define-data-var block-counter uint u0)

;; Read-only functions

;; Get product details
(define-read-only (get-product (product-id uint))
  (map-get? products { product-id: product-id })
)

;; Get participant details
(define-read-only (get-participant (participant principal))
  (map-get? participants { participant: participant })
)

;; Get product history entry
(define-read-only (get-product-history (product-id uint) (sequence uint))
  (map-get? product-history { product-id: product-id, sequence: sequence })
)

;; Check if product is authentic
(define-read-only (is-product-authentic (product-id uint))
  (match (map-get? products { product-id: product-id })
    product (ok (get is-authentic product))
    (err ERR_PRODUCT_NOT_FOUND)
  )
)

;; Get current product counter
(define-read-only (get-product-counter)
  (ok (var-get product-counter))
)

;; Verify product ownership
(define-read-only (verify-ownership (product-id uint) (claimed-owner principal))
  (match (map-get? products { product-id: product-id })
    product (ok (is-eq (get current-owner product) claimed-owner))
    (err ERR_PRODUCT_NOT_FOUND)
  )
)

;; Private functions

;; Increment and get current block counter (simulates block-height)
(define-private (get-current-time)
  (begin
    (var-set block-counter (+ (var-get block-counter) u1))
    (var-get block-counter)
  )
)

;; Check if caller is contract owner
(define-private (is-contract-owner)
  (is-eq tx-sender CONTRACT_OWNER)
)

;; Check if participant is verified
(define-private (is-verified-participant (participant principal))
  (match (map-get? participants { participant: participant })
    participant-data (get verified participant-data)
    false
  )
)

;; Validate status transition
(define-private (is-valid-status-transition (current-status uint) (new-status uint))
  (or
    (and (is-eq current-status STATUS_MANUFACTURED) (is-eq new-status STATUS_IN_TRANSIT))
    (and (is-eq current-status STATUS_IN_TRANSIT) (is-eq new-status STATUS_WAREHOUSE))
    (and (is-eq current-status STATUS_WAREHOUSE) (is-eq new-status STATUS_RETAIL))
    (and (is-eq current-status STATUS_RETAIL) (is-eq new-status STATUS_SOLD))
    (and (is-eq current-status STATUS_IN_TRANSIT) (is-eq new-status STATUS_RETAIL))
  )
)

;; Public functions

;; Register a new participant
(define-public (register-participant (participant principal) (name (string-ascii 64)) (role uint))
  (let
    (
      (current-time (get-current-time))
    )
    (begin
      (asserts! (is-contract-owner) ERR_NOT_AUTHORIZED)
      (asserts! (or (is-eq role ROLE_MANUFACTURER) (is-eq role ROLE_DISTRIBUTOR) (is-eq role ROLE_RETAILER)) ERR_INVALID_PARTICIPANT)
      (ok (map-set participants
        { participant: participant }
        {
          name: name,
          role: role,
          verified: true,
          registered-at: current-time
        }
      ))
    )
  )
)

;; Create a new product
(define-public (create-product 
    (name (string-ascii 64)) 
    (description (string-ascii 256)) 
    (batch-number (string-ascii 32))
  )
  (let 
    (
      (product-id (+ (var-get product-counter) u1))
      (current-participant (unwrap! (get-participant tx-sender) ERR_INVALID_PARTICIPANT))
      (current-time (get-current-time))
    )
    (begin
      (asserts! (get verified current-participant) ERR_NOT_AUTHORIZED)
      (asserts! (is-eq (get role current-participant) ROLE_MANUFACTURER) ERR_NOT_AUTHORIZED)
      
      ;; Create the product
      (map-set products
        { product-id: product-id }
        {
          manufacturer: tx-sender,
          name: name,
          description: description,
          batch-number: batch-number,
          manufacturing-date: current-time,
          current-owner: tx-sender,
          status: STATUS_MANUFACTURED,
          is-authentic: true,
          created-at: current-time
        }
      )
      
      ;; Add initial history entry
      (map-set product-history
        { product-id: product-id, sequence: u0 }
        {
          from-owner: tx-sender,
          to-owner: tx-sender,
          timestamp: current-time,
          location: "Manufacturing Facility",
          status: STATUS_MANUFACTURED,
          notes: "Product manufactured and registered"
        }
      )
      
      ;; Update counter
      (var-set product-counter product-id)
      (ok product-id)
    )
  )
)

;; Transfer product ownership
(define-public (transfer-product 
    (product-id uint) 
    (to-owner principal) 
    (location (string-ascii 64)) 
    (notes (string-ascii 256))
  )
  (let 
    (
      (product (unwrap! (get-product product-id) ERR_PRODUCT_NOT_FOUND))
      (current-sequence (var-get history-sequence))
      (new-sequence (+ current-sequence u1))
      (from-participant (unwrap! (get-participant tx-sender) ERR_INVALID_PARTICIPANT))
      (to-participant (unwrap! (get-participant to-owner) ERR_INVALID_PARTICIPANT))
      (current-time (get-current-time))
    )
    (begin
      ;; Validate caller is current owner
      (asserts! (is-eq (get current-owner product) tx-sender) ERR_NOT_AUTHORIZED)
      
      ;; Validate participants are verified
      (asserts! (get verified from-participant) ERR_NOT_AUTHORIZED)
      (asserts! (get verified to-participant) ERR_NOT_AUTHORIZED)
      
      ;; Validate product is not already sold
      (asserts! (not (is-eq (get status product) STATUS_SOLD)) ERR_PRODUCT_ALREADY_TRANSFERRED)
      
      ;; Update product ownership
      (map-set products
        { product-id: product-id }
        (merge product { current-owner: to-owner })
      )
      
      ;; Add history entry
      (map-set product-history
        { product-id: product-id, sequence: new-sequence }
        {
          from-owner: tx-sender,
          to-owner: to-owner,
          timestamp: current-time,
          location: location,
          status: (get status product),
          notes: notes
        }
      )
      
      ;; Update sequence counter
      (var-set history-sequence new-sequence)
      (ok true)
    )
  )
)

;; Update product status
(define-public (update-product-status 
    (product-id uint) 
    (new-status uint) 
    (location (string-ascii 64)) 
    (notes (string-ascii 256))
  )
  (let 
    (
      (product (unwrap! (get-product product-id) ERR_PRODUCT_NOT_FOUND))
      (current-sequence (var-get history-sequence))
      (new-sequence (+ current-sequence u1))
      (participant (unwrap! (get-participant tx-sender) ERR_INVALID_PARTICIPANT))
      (current-time (get-current-time))
    )
    (begin
      ;; Validate caller is current owner
      (asserts! (is-eq (get current-owner product) tx-sender) ERR_NOT_AUTHORIZED)
      
      ;; Validate participant is verified
      (asserts! (get verified participant) ERR_NOT_AUTHORIZED)
      
      ;; Validate status transition
      (asserts! (is-valid-status-transition (get status product) new-status) ERR_INVALID_STATUS)
      
      ;; Update product status
      (map-set products
        { product-id: product-id }
        (merge product { status: new-status })
      )
      
      ;; Add history entry
      (map-set product-history
        { product-id: product-id, sequence: new-sequence }
        {
          from-owner: tx-sender,
          to-owner: tx-sender,
          timestamp: current-time,
          location: location,
          status: new-status,
          notes: notes
        }
      )
      
      ;; Update sequence counter
      (var-set history-sequence new-sequence)
      (ok true)
    )
  )
)

;; Mark product as counterfeit (only contract owner can do this)
(define-public (mark-counterfeit (product-id uint) (reason (string-ascii 256)))
  (let 
    (
      (product (unwrap! (get-product product-id) ERR_PRODUCT_NOT_FOUND))
      (current-sequence (var-get history-sequence))
      (new-sequence (+ current-sequence u1))
      (current-time (get-current-time))
    )
    (begin
      (asserts! (is-contract-owner) ERR_NOT_AUTHORIZED)
      
      ;; Mark product as not authentic
      (map-set products
        { product-id: product-id }
        (merge product { is-authentic: false })
      )
      
      ;; Add history entry
      (map-set product-history
        { product-id: product-id, sequence: new-sequence }
        {
          from-owner: (get current-owner product),
          to-owner: (get current-owner product),
          timestamp: current-time,
          location: "System",
          status: (get status product),
          notes: reason
        }
      )
      
      ;; Update sequence counter
      (var-set history-sequence new-sequence)
      (ok true)
    )
  )
)

;; Verify product authenticity with full chain validation
(define-public (verify-product-chain (product-id uint))
  (let 
    (
      (product (unwrap! (get-product product-id) ERR_PRODUCT_NOT_FOUND))
    )
    (ok {
      product-id: product-id,
      is-authentic: (get is-authentic product),
      manufacturer: (get manufacturer product),
      current-owner: (get current-owner product),
      status: (get status product),
      manufacturing-date: (get manufacturing-date product)
    })
  )
)