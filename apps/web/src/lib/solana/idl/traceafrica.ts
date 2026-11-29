/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/traceafrica.json`.
 */
export type Traceafrica = {
  "address": "79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9",
  "metadata": {
    "name": "traceafrica",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "TraceAfrica Anchor program: organization authority and platform verification on Solana"
  },
  "instructions": [
    {
      "name": "acceptPlatformAdmin",
      "docs": [
        "The proposed admin signs to accept the handover."
      ],
      "discriminator": [
        138,
        66,
        59,
        92,
        174,
        222,
        99,
        82
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "newAdmin",
          "signer": true
        }
      ],
      "args": []
    },
    {
      "name": "acceptSale",
      "docs": [
        "Verified buyer accepts the exact terms."
      ],
      "discriminator": [
        214,
        163,
        59,
        10,
        203,
        147,
        136,
        251
      ],
      "accounts": [
        {
          "name": "buyerOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "buyerOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "sale",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  97,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "sale.saleId",
                "account": "saleAccount"
              }
            ]
          }
        },
        {
          "name": "authority",
          "signer": true
        }
      ],
      "args": [
        {
          "name": "expectedPriceLamports",
          "type": "u64"
        },
        {
          "name": "expectedTermsHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "acceptTransfer",
      "docs": [
        "Receiver's authority accepts custody (sale-linked transfers require a paid sale)."
      ],
      "discriminator": [
        94,
        249,
        171,
        62,
        208,
        120,
        49,
        110
      ],
      "accounts": [
        {
          "name": "toOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "toOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "batch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "transfer",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  110,
                  115,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "fromAuthority",
          "writable": true
        },
        {
          "name": "sale",
          "writable": true,
          "optional": true
        },
        {
          "name": "authority",
          "signer": true
        }
      ],
      "args": []
    },
    {
      "name": "adminReassignOrganizationAuthority",
      "docs": [
        "Admin replaces an organization's authority (recovery / squatting resolution)."
      ],
      "discriminator": [
        63,
        227,
        53,
        93,
        82,
        221,
        65,
        13
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "organization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "organization.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "platformConfig"
          ]
        }
      ],
      "args": [
        {
          "name": "newAuthority",
          "type": "pubkey"
        },
        {
          "name": "newSettlementWallet",
          "type": {
            "option": "pubkey"
          }
        }
      ]
    },
    {
      "name": "attestBankPayment",
      "docs": [
        "Platform admin attests a reviewed bank payment for one specific sale."
      ],
      "discriminator": [
        199,
        127,
        4,
        124,
        21,
        77,
        239,
        96
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "sale",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  97,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "sale.saleId",
                "account": "saleAccount"
              }
            ]
          }
        },
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "platformConfig"
          ]
        }
      ],
      "args": [
        {
          "name": "expectedTermsHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "paymentReference",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "cancelSale",
      "docs": [
        "Seller or buyer cancels an unpaid sale."
      ],
      "discriminator": [
        82,
        137,
        56,
        136,
        94,
        9,
        205,
        10
      ],
      "accounts": [
        {
          "name": "partyOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "partyOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "sale",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  97,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "sale.saleId",
                "account": "saleAccount"
              }
            ]
          }
        },
        {
          "name": "batch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "sale.batchId",
                "account": "saleAccount"
              }
            ]
          }
        },
        {
          "name": "authority",
          "signer": true
        }
      ],
      "args": []
    },
    {
      "name": "cancelTransfer",
      "docs": [
        "Sender cancels or receiver rejects a pending transfer."
      ],
      "discriminator": [
        50,
        32,
        70,
        130,
        142,
        41,
        111,
        175
      ],
      "accounts": [
        {
          "name": "partyOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "partyOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "batch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "transfer",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  110,
                  115,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "fromAuthority",
          "writable": true
        },
        {
          "name": "authority",
          "signer": true
        }
      ],
      "args": []
    },
    {
      "name": "createSale",
      "docs": [
        "Verified seller proposes fixed sale terms to a verified buyer; reserves the batch."
      ],
      "discriminator": [
        137,
        197,
        124,
        245,
        254,
        35,
        17,
        12
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "sellerOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "sellerOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "buyerOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "buyerOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "batch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "sale",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  97,
                  108,
                  101
                ]
              },
              {
                "kind": "arg",
                "path": "saleId"
              }
            ]
          }
        },
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "saleId",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "priceLamports",
          "type": "u64"
        },
        {
          "name": "paymentMethod",
          "type": {
            "defined": {
              "name": "paymentMethod"
            }
          }
        },
        {
          "name": "termsHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "initializePlatform",
      "docs": [
        "Create the platform config. Only the program upgrade authority may call this."
      ],
      "discriminator": [
        119,
        201,
        101,
        45,
        75,
        122,
        89,
        3
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "programData",
          "docs": [
            "This program's ProgramData account (address derived from the program id under",
            "the upgradeable loader), whose upgrade authority must be the payer."
          ],
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  91,
                  64,
                  221,
                  170,
                  107,
                  86,
                  126,
                  199,
                  65,
                  210,
                  21,
                  251,
                  85,
                  17,
                  60,
                  221,
                  100,
                  165,
                  119,
                  98,
                  56,
                  189,
                  178,
                  18,
                  89,
                  83,
                  27,
                  208,
                  179,
                  155,
                  165,
                  114
                ]
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                2,
                168,
                246,
                145,
                78,
                136,
                161,
                176,
                226,
                16,
                21,
                62,
                247,
                99,
                174,
                43,
                0,
                194,
                185,
                61,
                22,
                193,
                36,
                210,
                192,
                83,
                122,
                16,
                4,
                128,
                0,
                0
              ]
            }
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "admin",
          "type": "pubkey"
        },
        {
          "name": "feeLamports",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initiateTransfer",
      "docs": [
        "Custodian proposes a custody transfer; custody changes only on `accept_transfer`."
      ],
      "discriminator": [
        128,
        229,
        77,
        5,
        65,
        234,
        228,
        75
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "fromOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "fromOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "toOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "toOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "batch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "transfer",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  110,
                  115,
                  102,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "batch.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "sale",
          "optional": true
        },
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "paySaleSol",
      "docs": [
        "Buyer pays the exact agreed lamports to the seller; sale becomes Paid atomically."
      ],
      "discriminator": [
        156,
        34,
        96,
        119,
        135,
        109,
        58,
        27
      ],
      "accounts": [
        {
          "name": "buyerOrg",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "buyerOrg.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "sale",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  97,
                  108,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "sale.saleId",
                "account": "saleAccount"
              }
            ]
          }
        },
        {
          "name": "sellerSettlement",
          "writable": true
        },
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "proposePlatformAdmin",
      "docs": [
        "Current admin proposes a new platform admin (two-step handover)."
      ],
      "discriminator": [
        26,
        187,
        5,
        155,
        78,
        207,
        193,
        4
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "platformConfig"
          ]
        }
      ],
      "args": [
        {
          "name": "proposedAdmin",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "registerBatch",
      "docs": [
        "An active organization's bound authority wallet commits a finalized batch on chain."
      ],
      "discriminator": [
        255,
        186,
        59,
        153,
        95,
        233,
        143,
        171
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "organization",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "organization.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "batch",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "arg",
                "path": "batchId"
              }
            ]
          }
        },
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "organization"
          ]
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "batchId",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "quantityScaled",
          "type": "u64"
        },
        {
          "name": "unit",
          "type": {
            "array": [
              "u8",
              8
            ]
          }
        },
        {
          "name": "recordHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "registerOrganization",
      "docs": [
        "The organization's wallet registers itself as the organization authority."
      ],
      "discriminator": [
        183,
        29,
        228,
        76,
        94,
        9,
        196,
        137
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "organization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "arg",
                "path": "orgId"
              }
            ]
          }
        },
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "orgId",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "settlementWallet",
          "type": {
            "option": "pubkey"
          }
        }
      ]
    },
    {
      "name": "setOrganizationActive",
      "docs": [
        "Admin suspends or reactivates an organization."
      ],
      "discriminator": [
        149,
        8,
        87,
        66,
        74,
        235,
        6,
        211
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "organization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "organization.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "platformConfig"
          ]
        }
      ],
      "args": [
        {
          "name": "isActive",
          "type": "bool"
        }
      ]
    },
    {
      "name": "setOrganizationVerification",
      "docs": [
        "Admin records the platform verification decision on chain."
      ],
      "discriminator": [
        162,
        244,
        80,
        90,
        196,
        205,
        14,
        253
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "organization",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "organization.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "platformConfig"
          ]
        }
      ],
      "args": [
        {
          "name": "newStatus",
          "type": {
            "defined": {
              "name": "verificationStatus"
            }
          }
        }
      ]
    },
    {
      "name": "setPlatformPaused",
      "docs": [
        "Admin pauses or unpauses new organization registrations."
      ],
      "discriminator": [
        87,
        242,
        5,
        105,
        13,
        128,
        229,
        242
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "platformConfig"
          ]
        }
      ],
      "args": [
        {
          "name": "isPaused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "transformBatches",
      "docs": [
        "Atomically consumes two available input batches held by the signing organization",
        "and registers one output batch that records both parents."
      ],
      "discriminator": [
        114,
        57,
        119,
        165,
        161,
        156,
        142,
        30
      ],
      "accounts": [
        {
          "name": "platformConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  116,
                  102,
                  111,
                  114,
                  109,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "organization",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  114,
                  103,
                  97,
                  110,
                  105,
                  122,
                  97,
                  116,
                  105,
                  111,
                  110
                ]
              },
              {
                "kind": "account",
                "path": "organization.orgId",
                "account": "organizationAccount"
              }
            ]
          }
        },
        {
          "name": "inputA",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "inputA.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "inputB",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "account",
                "path": "inputB.batchId",
                "account": "batchAccount"
              }
            ]
          }
        },
        {
          "name": "output",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  116,
                  99,
                  104
                ]
              },
              {
                "kind": "arg",
                "path": "outputBatchId"
              }
            ]
          }
        },
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "organization"
          ]
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "outputBatchId",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "quantityScaled",
          "type": "u64"
        },
        {
          "name": "unit",
          "type": {
            "array": [
              "u8",
              8
            ]
          }
        },
        {
          "name": "recordHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "batchAccount",
      "discriminator": [
        129,
        131,
        54,
        99,
        180,
        237,
        101,
        67
      ]
    },
    {
      "name": "custodyTransfer",
      "discriminator": [
        203,
        102,
        194,
        24,
        210,
        132,
        246,
        141
      ]
    },
    {
      "name": "organizationAccount",
      "discriminator": [
        188,
        133,
        114,
        111,
        191,
        0,
        19,
        74
      ]
    },
    {
      "name": "platformConfig",
      "discriminator": [
        160,
        78,
        128,
        0,
        248,
        83,
        230,
        160
      ]
    },
    {
      "name": "saleAccount",
      "discriminator": [
        213,
        18,
        87,
        228,
        218,
        230,
        207,
        182
      ]
    }
  ],
  "events": [
    {
      "name": "batchRegistered",
      "discriminator": [
        125,
        239,
        216,
        76,
        8,
        32,
        199,
        204
      ]
    },
    {
      "name": "batchTransformed",
      "discriminator": [
        160,
        138,
        83,
        226,
        37,
        11,
        193,
        146
      ]
    },
    {
      "name": "custodyTransferAccepted",
      "discriminator": [
        143,
        206,
        0,
        155,
        204,
        5,
        190,
        1
      ]
    },
    {
      "name": "custodyTransferCancelled",
      "discriminator": [
        243,
        6,
        52,
        176,
        58,
        91,
        200,
        109
      ]
    },
    {
      "name": "custodyTransferInitiated",
      "discriminator": [
        28,
        172,
        119,
        109,
        159,
        148,
        197,
        62
      ]
    },
    {
      "name": "organizationActiveToggled",
      "discriminator": [
        213,
        247,
        11,
        35,
        92,
        216,
        155,
        68
      ]
    },
    {
      "name": "organizationAuthorityReassigned",
      "discriminator": [
        55,
        124,
        144,
        15,
        49,
        235,
        94,
        6
      ]
    },
    {
      "name": "organizationRegistered",
      "discriminator": [
        135,
        72,
        104,
        102,
        57,
        83,
        60,
        253
      ]
    },
    {
      "name": "organizationVerificationUpdated",
      "discriminator": [
        108,
        139,
        178,
        237,
        140,
        251,
        138,
        76
      ]
    },
    {
      "name": "platformAdminAccepted",
      "discriminator": [
        128,
        180,
        47,
        62,
        72,
        46,
        54,
        133
      ]
    },
    {
      "name": "platformAdminProposed",
      "discriminator": [
        112,
        5,
        61,
        49,
        173,
        29,
        62,
        66
      ]
    },
    {
      "name": "platformInitialized",
      "discriminator": [
        16,
        222,
        212,
        5,
        213,
        140,
        112,
        162
      ]
    },
    {
      "name": "platformPauseToggled",
      "discriminator": [
        37,
        90,
        30,
        242,
        79,
        111,
        135,
        215
      ]
    },
    {
      "name": "saleCreated",
      "discriminator": [
        164,
        187,
        32,
        35,
        143,
        167,
        235,
        132
      ]
    },
    {
      "name": "salePaid",
      "discriminator": [
        124,
        72,
        17,
        179,
        137,
        248,
        8,
        117
      ]
    },
    {
      "name": "saleStatusChanged",
      "discriminator": [
        87,
        128,
        155,
        64,
        178,
        121,
        213,
        253
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Signer is not allowed to perform this action"
    },
    {
      "code": 6001,
      "name": "platformPaused",
      "msg": "The platform is paused"
    },
    {
      "code": 6002,
      "name": "invalidOrganizationId",
      "msg": "Organization id must not be all zeros"
    },
    {
      "code": 6003,
      "name": "invalidAuthority",
      "msg": "Wallet must not be the default public key"
    },
    {
      "code": 6004,
      "name": "notUpgradeAuthority",
      "msg": "Only the program upgrade authority can initialize the platform"
    },
    {
      "code": 6005,
      "name": "noPendingAdmin",
      "msg": "No pending platform admin to accept"
    },
    {
      "code": 6006,
      "name": "organizationInactive",
      "msg": "Organization is suspended on chain"
    },
    {
      "code": 6007,
      "name": "invalidBatchId",
      "msg": "Batch id must not be all zeros"
    },
    {
      "code": 6008,
      "name": "invalidQuantity",
      "msg": "Batch quantity must be greater than zero"
    },
    {
      "code": 6009,
      "name": "invalidUnit",
      "msg": "Batch unit must not be empty"
    },
    {
      "code": 6010,
      "name": "invalidRecordHash",
      "msg": "Batch record hash must not be all zeros"
    },
    {
      "code": 6011,
      "name": "batchNotAvailable",
      "msg": "Batch is not available (consumed, pending transfer, or reserved)"
    },
    {
      "code": 6012,
      "name": "notCustodian",
      "msg": "Batch is not held by this organization"
    },
    {
      "code": 6013,
      "name": "duplicateInput",
      "msg": "The two transformation inputs must be different batches"
    },
    {
      "code": 6014,
      "name": "sameOrganization",
      "msg": "Sender and receiver organizations must differ"
    },
    {
      "code": 6015,
      "name": "transferMismatch",
      "msg": "Transfer does not belong to this batch or organization"
    },
    {
      "code": 6016,
      "name": "organizationNotVerified",
      "msg": "Organization must be platform-verified for commercial sales"
    },
    {
      "code": 6017,
      "name": "invalidSaleState",
      "msg": "Sale is not in the required state"
    },
    {
      "code": 6018,
      "name": "saleTermsMismatch",
      "msg": "Sale terms do not match"
    },
    {
      "code": 6019,
      "name": "saleNotPaid",
      "msg": "Sale must be paid before custody can complete"
    },
    {
      "code": 6020,
      "name": "wrongPaymentMethod",
      "msg": "Wrong payment method for this sale"
    },
    {
      "code": 6021,
      "name": "invalidPrice",
      "msg": "Sale price must be greater than zero"
    },
    {
      "code": 6022,
      "name": "invalidSaleId",
      "msg": "Sale id must not be all zeros"
    }
  ],
  "types": [
    {
      "name": "batchAccount",
      "docs": [
        "One per finalized lot. PDA seeds: `[b\"batch\", batch_id]`, where `batch_id` is the",
        "16 raw bytes of the Supabase `batches.id` UUID."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "originatingOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "currentCustodianOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "currentCustodian",
            "docs": [
              "Authority wallet that held custody when registered or last transferred."
            ],
            "type": "pubkey"
          },
          {
            "name": "quantityScaled",
            "docs": [
              "Quantity scaled by 10^6 (matches Supabase numeric(15,6))."
            ],
            "type": "u64"
          },
          {
            "name": "unit",
            "docs": [
              "ASCII unit code padded with trailing zero bytes (e.g. \"kg\", \"g\", \"t\", \"lb\", \"ct\")."
            ],
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "recordHash",
            "docs": [
              "SHA-256 digest of the canonicalized batch record."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "lifecycleStatus",
            "type": {
              "defined": {
                "name": "batchLifecycleStatus"
              }
            }
          },
          {
            "name": "isLocked",
            "type": "bool"
          },
          {
            "name": "registeredAt",
            "type": "i64"
          },
          {
            "name": "updatedAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "parentA",
            "docs": [
              "First parent batch id for a transformation output (all zeros for source lots).",
              "Occupies the bytes previously reserved, so existing accounts decode unchanged."
            ],
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "parentB",
            "docs": [
              "Second parent batch id for a transformation output (all zeros for source lots)."
            ],
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          }
        ]
      }
    },
    {
      "name": "batchLifecycleStatus",
      "docs": [
        "Lifecycle state of an on-chain batch. Borsh encodes it as one byte, matching",
        "Supabase `batches.lifecycle_status`: 0 draft (off-chain only), 1 available,",
        "2 transfer_pending, 3 consumed."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "draft"
          },
          {
            "name": "available"
          },
          {
            "name": "transferPending"
          },
          {
            "name": "consumed"
          }
        ]
      }
    },
    {
      "name": "batchRegistered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "originatingOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "quantityScaled",
            "type": "u64"
          },
          {
            "name": "unit",
            "type": {
              "array": [
                "u8",
                8
              ]
            }
          },
          {
            "name": "recordHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "batchTransformed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "outputBatchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "parentA",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "parentB",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "organization",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "quantityScaled",
            "type": "u64"
          },
          {
            "name": "recordHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "custodyTransfer",
      "docs": [
        "Pending two-party custody transfer. PDA seeds: `[b\"transfer\", batch_id]` — at most one",
        "open transfer per batch. Closed (rent refunded to the initiator) on accept or cancel."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "fromOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "toOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "fromAuthority",
            "docs": [
              "Wallet that initiated (and paid rent for) the transfer."
            ],
            "type": "pubkey"
          },
          {
            "name": "sale",
            "docs": [
              "Sale account this transfer completes, or the default key for a non-sale transfer."
            ],
            "type": "pubkey"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "custodyTransferAccepted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "fromOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "toOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "newCustodian",
            "type": "pubkey"
          },
          {
            "name": "sale",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "custodyTransferCancelled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "cancelledBy",
            "type": "pubkey"
          },
          {
            "name": "rejectedByReceiver",
            "type": "bool"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "custodyTransferInitiated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "fromOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "toOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "sale",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "organizationAccount",
      "docs": [
        "One per organization. PDA seeds: `[b\"organization\", org_id]`, where `org_id` is the",
        "16 raw bytes of the Supabase `organizations.id` UUID."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "orgId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "authority",
            "docs": [
              "Designated signing wallet. Proven on chain: it must sign `register_organization`."
            ],
            "type": "pubkey"
          },
          {
            "name": "settlementWallet",
            "docs": [
              "Wallet that receives sale proceeds (defaults to the authority)."
            ],
            "type": "pubkey"
          },
          {
            "name": "verificationStatus",
            "type": {
              "defined": {
                "name": "verificationStatus"
              }
            }
          },
          {
            "name": "isActive",
            "docs": [
              "False while suspended by the platform admin."
            ],
            "type": "bool"
          },
          {
            "name": "registeredAt",
            "type": "i64"
          },
          {
            "name": "updatedAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "reserved",
            "docs": [
              "32 pre-allocated bytes reserved for future fixed-size fields (replaces these bytes in-place without realloc, like BatchAccount::parent_a/parent_b)."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "organizationActiveToggled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "orgId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "isActive",
            "type": "bool"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "organizationAuthorityReassigned",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "orgId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "oldAuthority",
            "type": "pubkey"
          },
          {
            "name": "newAuthority",
            "type": "pubkey"
          },
          {
            "name": "settlementWallet",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "organizationRegistered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "orgId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "settlementWallet",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "organizationVerificationUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "orgId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "previousStatus",
            "type": {
              "defined": {
                "name": "verificationStatus"
              }
            }
          },
          {
            "name": "newStatus",
            "type": {
              "defined": {
                "name": "verificationStatus"
              }
            }
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "paymentMethod",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "sol"
          },
          {
            "name": "bank"
          }
        ]
      }
    },
    {
      "name": "platformAdminAccepted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "oldAdmin",
            "type": "pubkey"
          },
          {
            "name": "newAdmin",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "platformAdminProposed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "proposedAdmin",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "platformConfig",
      "docs": [
        "Singleton platform configuration. PDA seeds: `[b\"platform_config\"]`."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "docs": [
              "Platform administrator wallet (signs verification and suspension decisions)."
            ],
            "type": "pubkey"
          },
          {
            "name": "pendingAdmin",
            "docs": [
              "Proposed new admin; becomes `admin` only when that wallet accepts."
            ],
            "type": {
              "option": "pubkey"
            }
          },
          {
            "name": "feeLamports",
            "docs": [
              "Platform fee in lamports (reserved for later payment tasks)."
            ],
            "type": "u64"
          },
          {
            "name": "isPaused",
            "docs": [
              "Emergency pause: blocks new organization registrations."
            ],
            "type": "bool"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "platformInitialized",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "feeLamports",
            "type": "u64"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "platformPauseToggled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "isPaused",
            "type": "bool"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "saleAccount",
      "docs": [
        "Fixed-term commercial sale. PDA seeds: `[b\"sale\", sale_id]`, `sale_id` = Supabase",
        "`sales.id` UUID bytes. Terms (price, method, terms hash, parties, batch) never change."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "saleId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "sellerOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "buyerOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "sellerSettlement",
            "docs": [
              "Seller settlement wallet snapshotted when the sale was created (SOL recipient)."
            ],
            "type": "pubkey"
          },
          {
            "name": "priceLamports",
            "type": "u64"
          },
          {
            "name": "paymentMethod",
            "type": {
              "defined": {
                "name": "paymentMethod"
              }
            }
          },
          {
            "name": "termsHash",
            "docs": [
              "SHA-256 of the canonical off-chain sale terms document."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "saleStatus"
              }
            }
          },
          {
            "name": "paymentReference",
            "docs": [
              "SOL: zero. Bank: SHA-256 of the reviewed payment-evidence decision."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "paidBy",
            "docs": [
              "Buyer wallet (SOL) or platform admin (bank attestation) that satisfied payment."
            ],
            "type": "pubkey"
          },
          {
            "name": "paidAt",
            "type": "i64"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "updatedAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "saleCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "saleId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "batchId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "sellerOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "buyerOrg",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "priceLamports",
            "type": "u64"
          },
          {
            "name": "termsHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "salePaid",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "saleId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "priceLamports",
            "type": "u64"
          },
          {
            "name": "paidBy",
            "type": "pubkey"
          },
          {
            "name": "recipient",
            "type": "pubkey"
          },
          {
            "name": "bankAttested",
            "type": "bool"
          },
          {
            "name": "paymentReference",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "saleStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "proposed"
          },
          {
            "name": "accepted"
          },
          {
            "name": "paid"
          },
          {
            "name": "completed"
          },
          {
            "name": "cancelled"
          }
        ]
      }
    },
    {
      "name": "saleStatusChanged",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "saleId",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "saleStatus"
              }
            }
          },
          {
            "name": "actor",
            "type": "pubkey"
          },
          {
            "name": "timestamp",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "verificationStatus",
      "docs": [
        "Platform verification state of an organization. Borsh encodes it as one byte,",
        "matching Supabase `organizations.verification_status` order:",
        "0 unverified/self-registered, 1 pending, 2 verified, 3 rejected, 4 revoked."
      ],
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "selfRegistered"
          },
          {
            "name": "pendingReview"
          },
          {
            "name": "verified"
          },
          {
            "name": "rejected"
          },
          {
            "name": "revoked"
          }
        ]
      }
    }
  ]
};
