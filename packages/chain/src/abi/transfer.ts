// Gerado de artefatos Foundry por scripts/generate-transfer-abis.mjs.

export const eligibilityRegistryAbi = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "administrator_",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "administrator",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "baseAt",
    "inputs": [
      {
        "name": "",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "",
        "type": "uint8",
        "internalType": "enum EligibilityRegistry.Asset"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "configureGroup",
    "inputs": [
      {
        "name": "groupId",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "approved",
        "type": "bool",
        "internalType": "bool"
      },
      {
        "name": "jurisdiction",
        "type": "uint8",
        "internalType": "uint8"
      },
      {
        "name": "validUntil",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "groupState",
    "inputs": [
      {
        "name": "groupId",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct EligibilityRegistry.GroupState",
        "components": [
          {
            "name": "approved",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "jurisdiction",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "validUntil",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "epoch",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "linkWallet",
    "inputs": [
      {
        "name": "wallet",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "groupId",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "registerGroup",
    "inputs": [
      {
        "name": "groupId",
        "type": "bytes32",
        "internalType": "bytes32"
      },
      {
        "name": "eurBaseAt",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "usdBaseAt",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "setWalletSuspended",
    "inputs": [
      {
        "name": "wallet",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "suspended",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "walletState",
    "inputs": [
      {
        "name": "wallet",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct EligibilityRegistry.WalletState",
        "components": [
          {
            "name": "groupId",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "suspended",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "epoch",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "event",
    "name": "GroupConfigured",
    "inputs": [
      {
        "name": "groupId",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      },
      {
        "name": "approved",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      },
      {
        "name": "jurisdiction",
        "type": "uint8",
        "indexed": false,
        "internalType": "uint8"
      },
      {
        "name": "validUntil",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      },
      {
        "name": "epoch",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "WalletLinked",
    "inputs": [
      {
        "name": "wallet",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "groupId",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "WalletSuspensionChanged",
    "inputs": [
      {
        "name": "wallet",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "suspended",
        "type": "bool",
        "indexed": false,
        "internalType": "bool"
      },
      {
        "name": "epoch",
        "type": "uint64",
        "indexed": false,
        "internalType": "uint64"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "InvalidGroup",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidJurisdiction",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidWallet",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Unauthorized",
    "inputs": []
  }
] as const;

export const policyRegistryAbi = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "proposer_",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "initialConfig",
        "type": "tuple",
        "internalType": "struct PolicyConfig",
        "components": [
          {
            "name": "formatVersion",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "eur",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "usd",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "allowedPairsMask",
            "type": "uint16",
            "internalType": "uint16"
          }
        ]
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "POLICY_DOMAIN",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "activePolicy",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct PolicyRef",
        "components": [
          {
            "name": "configHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "activationEpoch",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "activePolicyConfig",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct PolicyConfig",
        "components": [
          {
            "name": "formatVersion",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "eur",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "usd",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "allowedPairsMask",
            "type": "uint16",
            "internalType": "uint16"
          }
        ]
      },
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct PolicyRef",
        "components": [
          {
            "name": "configHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "activationEpoch",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "candidate",
    "inputs": [
      {
        "name": "candidateId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "result",
        "type": "tuple",
        "internalType": "struct PolicyRegistry.Candidate",
        "components": [
          {
            "name": "config",
            "type": "tuple",
            "internalType": "struct PolicyConfig",
            "components": [
              {
                "name": "formatVersion",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "eur",
                "type": "tuple",
                "internalType": "struct AssetPolicy",
                "components": [
                  {
                    "name": "maxConcentrationBps",
                    "type": "uint16",
                    "internalType": "uint16"
                  },
                  {
                    "name": "lockDurationSeconds",
                    "type": "uint64",
                    "internalType": "uint64"
                  }
                ]
              },
              {
                "name": "usd",
                "type": "tuple",
                "internalType": "struct AssetPolicy",
                "components": [
                  {
                    "name": "maxConcentrationBps",
                    "type": "uint16",
                    "internalType": "uint16"
                  },
                  {
                    "name": "lockDurationSeconds",
                    "type": "uint64",
                    "internalType": "uint64"
                  }
                ]
              },
              {
                "name": "allowedPairsMask",
                "type": "uint16",
                "internalType": "uint16"
              }
            ]
          },
          {
            "name": "configHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "base",
            "type": "tuple",
            "internalType": "struct PolicyRef",
            "components": [
              {
                "name": "configHash",
                "type": "bytes32",
                "internalType": "bytes32"
              },
              {
                "name": "activationEpoch",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "proposer",
            "type": "address",
            "internalType": "address"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "hashConfig",
    "inputs": [
      {
        "name": "config",
        "type": "tuple",
        "internalType": "struct PolicyConfig",
        "components": [
          {
            "name": "formatVersion",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "eur",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "usd",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "allowedPairsMask",
            "type": "uint16",
            "internalType": "uint16"
          }
        ]
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "proposePolicy",
    "inputs": [
      {
        "name": "config",
        "type": "tuple",
        "internalType": "struct PolicyConfig",
        "components": [
          {
            "name": "formatVersion",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "eur",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "usd",
            "type": "tuple",
            "internalType": "struct AssetPolicy",
            "components": [
              {
                "name": "maxConcentrationBps",
                "type": "uint16",
                "internalType": "uint16"
              },
              {
                "name": "lockDurationSeconds",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "allowedPairsMask",
            "type": "uint16",
            "internalType": "uint16"
          }
        ]
      },
      {
        "name": "expectedBase",
        "type": "tuple",
        "internalType": "struct PolicyRef",
        "components": [
          {
            "name": "configHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "activationEpoch",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      }
    ],
    "outputs": [
      {
        "name": "candidateId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "proposer",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "address"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "event",
    "name": "PolicyProposed",
    "inputs": [
      {
        "name": "candidateId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "configHash",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      },
      {
        "name": "proposedBy",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "InvalidConfig",
    "inputs": []
  },
  {
    "type": "error",
    "name": "PolicyChanged",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Unauthorized",
    "inputs": []
  },
  {
    "type": "error",
    "name": "UnknownCandidate",
    "inputs": []
  }
] as const;

export const restrictedCurrencyAbi = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "eligibilityRegistry_",
        "type": "address",
        "internalType": "contract EligibilityRegistry"
      },
      {
        "name": "policyRegistry_",
        "type": "address",
        "internalType": "contract PolicyRegistry"
      },
      {
        "name": "asset_",
        "type": "uint8",
        "internalType": "enum EligibilityRegistry.Asset"
      },
      {
        "name": "allocations",
        "type": "tuple[]",
        "internalType": "struct RestrictedCurrency.Allocation[]",
        "components": [
          {
            "name": "wallet",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "amount",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "allowance",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "spender",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "approve",
    "inputs": [
      {
        "name": "spender",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "value",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "asset",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint8",
        "internalType": "enum EligibilityRegistry.Asset"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "balanceOf",
    "inputs": [
      {
        "name": "account",
        "type": "address",
        "internalType": "address"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "decimals",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint8",
        "internalType": "uint8"
      }
    ],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "eligibilityRegistry",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract EligibilityRegistry"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "fixedSupply",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "groupBalance",
    "inputs": [
      {
        "name": "groupId",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [
      {
        "name": "atoms",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "name",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "string",
        "internalType": "string"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "policyRegistry",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract PolicyRegistry"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "previewTransfer",
    "inputs": [
      {
        "name": "from",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "to",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "amount",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct TransferRules.Decision",
        "components": [
          {
            "name": "failureMask",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "availableAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "maxIncomingAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "configHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "activationEpoch",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "primaryFailure",
            "type": "uint8",
            "internalType": "enum TransferRules.Failure"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "symbol",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "string",
        "internalType": "string"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "totalSupply",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "transfer",
    "inputs": [
      {
        "name": "to",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "value",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "transferFrom",
    "inputs": [
      {
        "name": "from",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "to",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "value",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "bool",
        "internalType": "bool"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "event",
    "name": "Approval",
    "inputs": [
      {
        "name": "owner",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "spender",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "value",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "Transfer",
    "inputs": [
      {
        "name": "from",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "to",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      },
      {
        "name": "value",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "ERC20InsufficientAllowance",
    "inputs": [
      {
        "name": "spender",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "allowance",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "needed",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "ERC20InsufficientBalance",
    "inputs": [
      {
        "name": "sender",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "balance",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "needed",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "ERC20InvalidApprover",
    "inputs": [
      {
        "name": "approver",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "ERC20InvalidReceiver",
    "inputs": [
      {
        "name": "receiver",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "ERC20InvalidSender",
    "inputs": [
      {
        "name": "sender",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "ERC20InvalidSpender",
    "inputs": [
      {
        "name": "spender",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "EmptySupply",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidRegistry",
    "inputs": []
  },
  {
    "type": "error",
    "name": "LockMaturityOutOfRange",
    "inputs": []
  },
  {
    "type": "error",
    "name": "SupplySealed",
    "inputs": []
  },
  {
    "type": "error",
    "name": "TransferRestricted",
    "inputs": [
      {
        "name": "primaryFailure",
        "type": "uint8",
        "internalType": "enum TransferRules.Failure"
      },
      {
        "name": "failureMask",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "availableAt",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "maxIncomingAtoms",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "UnlinkedBootstrapWallet",
    "inputs": [
      {
        "name": "wallet",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "ZeroPolicyAmount",
    "inputs": []
  }
] as const;
