import { describe, it, expect, beforeEach } from 'vitest';
import { Clarinet, Tx, Chain, Account, types } from '@hirosystems/clarinet-sdk';

const CONTRACT_NAME = 'anti-counterfeit-sc-tracker';

describe('Anti-Counterfeiting Supply Chain Tracker', () => {
  let chain;
  let accounts;
  let deployer;
  let manufacturer;
  let distributor;
  let retailer;

  beforeEach(() => {
    const clarinet = new Clarinet();
    chain = clarinet.createEmptyChain();
    accounts = clarinet.getAccounts();
    
    deployer = accounts.get('deployer');
    manufacturer = accounts.get('wallet_1');
    distributor = accounts.get('wallet_2');
    retailer = accounts.get('wallet_3');
  });

  describe('Participant Registration', () => {
    it('should register a manufacturer successfully', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'register-participant',
          [
            types.principal(manufacturer.address),
            types.ascii('ABC Manufacturing'),
            types.uint(1) // ROLE_MANUFACTURER
          ],
          deployer.address
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.ok(types.bool(true)));
      expect(block.receipts[0].events).toHaveLength(0);
    });

    it('should fail when non-owner tries to register participant', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'register-participant',
          [
            types.principal(manufacturer.address),
            types.ascii('ABC Manufacturing'),
            types.uint(1)
          ],
          manufacturer.address // Non-owner calling
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.err(types.uint(100))); // ERR_NOT_AUTHORIZED
    });

    it('should get participant details', () => {
      // First register the participant
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'register-participant',
          [
            types.principal(manufacturer.address),
            types.ascii('ABC Manufacturing'),
            types.uint(1)
          ],
          deployer.address
        )
      ]);

      // Then get participant details
      const result = chain.callReadOnlyFn(
        CONTRACT_NAME,
        'get-participant',
        [types.principal(manufacturer.address)],
        deployer.address
      );

      expect(result.result).toContain('name');
      expect(result.result).toContain('role');
      expect(result.result).toContain('verified');
    });
  });

  describe('Product Management', () => {
    beforeEach(() => {
      // Register manufacturer before each test
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'register-participant',
          [
            types.principal(manufacturer.address),
            types.ascii('ABC Manufacturing'),
            types.uint(1)
          ],
          deployer.address
        )
      ]);
    });

    it('should create a product successfully', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [
            types.ascii('iPhone 15'),
            types.ascii('Latest iPhone model with advanced features'),
            types.ascii('BATCH-2024-001')
          ],
          manufacturer.address
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.ok(types.uint(1))); // First product ID
    });

    it('should get product details', () => {
      // Create a product first
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [
            types.ascii('iPhone 15'),
            types.ascii('Latest iPhone model'),
            types.ascii('BATCH-2024-001')
          ],
          manufacturer.address
        )
      ]);

      // Get product details
      const result = chain.callReadOnlyFn(
        CONTRACT_NAME,
        'get-product',
        [types.uint(1)],
        deployer.address
      );

      expect(result.result).toContain('manufacturer');
      expect(result.result).toContain('name');
      expect(result.result).toContain('is-authentic');
    });

    it('should verify product authenticity', () => {
      // Create a product
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [
            types.ascii('iPhone 15'),
            types.ascii('Latest iPhone model'),
            types.ascii('BATCH-2024-001')
          ],
          manufacturer.address
        )
      ]);

      // Verify authenticity
      const result = chain.callReadOnlyFn(
        CONTRACT_NAME,
        'is-product-authentic',
        [types.uint(1)],
        deployer.address
      );

      expect(result.result).toEqual(types.ok(types.bool(true)));
    });

    it('should fail to create product for non-manufacturer', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [
            types.ascii('Fake Product'),
            types.ascii('This should fail'),
            types.ascii('BATCH-FAKE')
          ],
          distributor.address // Not registered as manufacturer
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.err(types.uint(104))); // ERR_INVALID_PARTICIPANT
    });
  });

  describe('Product Transfer', () => {
    beforeEach(() => {
      // Register participants
      chain.mineBlock([
        Tx.contractCall(CONTRACT_NAME, 'register-participant', [
          types.principal(manufacturer.address), types.ascii('ABC Manufacturing'), types.uint(1)
        ], deployer.address),
        Tx.contractCall(CONTRACT_NAME, 'register-participant', [
          types.principal(distributor.address), types.ascii('XYZ Distribution'), types.uint(2)
        ], deployer.address)
      ]);

      // Create a product
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [
            types.ascii('iPhone 15'),
            types.ascii('Latest iPhone model'),
            types.ascii('BATCH-2024-001')
          ],
          manufacturer.address
        )
      ]);
    });

    it('should transfer product successfully', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'transfer-product',
          [
            types.uint(1), // product-id
            types.principal(distributor.address),
            types.ascii('Distribution Center'),
            types.ascii('Transferred to distributor')
          ],
          manufacturer.address
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.ok(types.bool(true)));
    });

    it('should verify ownership after transfer', () => {
      // Transfer product
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'transfer-product',
          [
            types.uint(1),
            types.principal(distributor.address),
            types.ascii('Distribution Center'),
            types.ascii('Transferred to distributor')
          ],
          manufacturer.address
        )
      ]);

      // Verify new ownership
      const result = chain.callReadOnlyFn(
        CONTRACT_NAME,
        'verify-ownership',
        [types.uint(1), types.principal(distributor.address)],
        deployer.address
      );

      expect(result.result).toEqual(types.ok(types.bool(true)));
    });

    it('should fail transfer from non-owner', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'transfer-product',
          [
            types.uint(1),
            types.principal(distributor.address),
            types.ascii('Unauthorized location'),
            types.ascii('This should fail')
          ],
          distributor.address // Not the owner
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.err(types.uint(100))); // ERR_NOT_AUTHORIZED
    });
  });

  describe('Status Updates', () => {
    beforeEach(() => {
      // Setup manufacturer and product
      chain.mineBlock([
        Tx.contractCall(CONTRACT_NAME, 'register-participant', [
          types.principal(manufacturer.address), types.ascii('ABC Manufacturing'), types.uint(1)
        ], deployer.address)
      ]);

      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [types.ascii('iPhone 15'), types.ascii('Latest iPhone'), types.ascii('BATCH-001')],
          manufacturer.address
        )
      ]);
    });

    it('should update product status successfully', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'update-product-status',
          [
            types.uint(1), // product-id
            types.uint(2), // STATUS_IN_TRANSIT
            types.ascii('Shipping Facility'),
            types.ascii('Product shipped to distributor')
          ],
          manufacturer.address
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.ok(types.bool(true)));
    });

    it('should fail invalid status transition', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'update-product-status',
          [
            types.uint(1),
            types.uint(5), // STATUS_SOLD (invalid from MANUFACTURED)
            types.ascii('Invalid Location'),
            types.ascii('This should fail')
          ],
          manufacturer.address
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.err(types.uint(103))); // ERR_INVALID_STATUS
    });
  });

  describe('Counterfeit Detection', () => {
    beforeEach(() => {
      // Setup and create product
      chain.mineBlock([
        Tx.contractCall(CONTRACT_NAME, 'register-participant', [
          types.principal(manufacturer.address), types.ascii('ABC Manufacturing'), types.uint(1)
        ], deployer.address)
      ]);

      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [types.ascii('iPhone 15'), types.ascii('Latest iPhone'), types.ascii('BATCH-001')],
          manufacturer.address
        )
      ]);
    });

    it('should mark product as counterfeit by owner', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'mark-counterfeit',
          [
            types.uint(1),
            types.ascii('Detected counterfeit during inspection')
          ],
          deployer.address // Contract owner
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.ok(types.bool(true)));
    });

    it('should verify product is no longer authentic after marking counterfeit', () => {
      // Mark as counterfeit
      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'mark-counterfeit',
          [types.uint(1), types.ascii('Counterfeit detected')],
          deployer.address
        )
      ]);

      // Check authenticity
      const result = chain.callReadOnlyFn(
        CONTRACT_NAME,
        'is-product-authentic',
        [types.uint(1)],
        deployer.address
      );

      expect(result.result).toEqual(types.ok(types.bool(false)));
    });

    it('should fail when non-owner tries to mark counterfeit', () => {
      const block = chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'mark-counterfeit',
          [types.uint(1), types.ascii('Unauthorized attempt')],
          manufacturer.address // Not contract owner
        )
      ]);

      expect(block.receipts[0].result).toEqual(types.err(types.uint(100))); // ERR_NOT_AUTHORIZED
    });
  });

  describe('Product Verification Chain', () => {
    it('should verify complete product chain', () => {
      // Setup participants and product
      chain.mineBlock([
        Tx.contractCall(CONTRACT_NAME, 'register-participant', [
          types.principal(manufacturer.address), types.ascii('ABC Manufacturing'), types.uint(1)
        ], deployer.address)
      ]);

      chain.mineBlock([
        Tx.contractCall(
          CONTRACT_NAME,
          'create-product',
          [types.ascii('iPhone 15'), types.ascii('Latest iPhone'), types.ascii('BATCH-001')],
          manufacturer.address
        )
      ]);

      // Verify product chain
      const result = chain.callReadOnlyFn(
        CONTRACT_NAME,
        'verify-product-chain',
        [types.uint(1)],
        deployer.address
      );

      expect(result.result).toContain('product-id');
      expect(result.result).toContain('is-authentic');
      expect(result.result).toContain('manufacturer');
      expect(result.result).toContain('current-owner');
    });
  });
});