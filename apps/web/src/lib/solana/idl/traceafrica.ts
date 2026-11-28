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
    }
  ],
  "accounts": [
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
    }
  ],
  "events": [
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
    }
  ],
  "types": [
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
              "Reserved for future fields without a realloc."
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
