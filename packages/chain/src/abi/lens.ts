// Gerado de artefatos Foundry por scripts/generate-transfer-abis.mjs.

export const marketLensAbi = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "market_",
        "type": "address",
        "internalType": "contract Market"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "compareTrade",
    "inputs": [
      {
        "name": "candidateConfig",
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
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "active",
        "type": "tuple",
        "internalType": "struct MarketLens.TradePreview",
        "components": [
          {
            "name": "evaluatedConfigHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "observedActive",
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
            "name": "materialAllowed",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "administrativeCode",
            "type": "uint8",
            "internalType": "enum MarketLens.AdministrativeCode"
          },
          {
            "name": "requiresReconsent",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "failedStep",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "blockNumber",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "blockTimestamp",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "steps",
            "type": "tuple[3]",
            "internalType": "struct SettlementPlan.Step[3]",
            "components": [
              {
                "name": "asset",
                "type": "uint8",
                "internalType": "enum EligibilityRegistry.Asset"
              },
              {
                "name": "from",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "to",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "amount",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "failure",
            "type": "uint8",
            "internalType": "enum MarketLens.MaterialFailure"
          },
          {
            "name": "availableAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "requiredAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "decision",
            "type": "tuple",
            "internalType": "struct TransferRules.MaterialDecision",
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
                "name": "primaryFailure",
                "type": "uint8",
                "internalType": "enum TransferRules.Failure"
              }
            ]
          }
        ]
      },
      {
        "name": "candidate",
        "type": "tuple",
        "internalType": "struct MarketLens.TradePreview",
        "components": [
          {
            "name": "evaluatedConfigHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "observedActive",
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
            "name": "materialAllowed",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "administrativeCode",
            "type": "uint8",
            "internalType": "enum MarketLens.AdministrativeCode"
          },
          {
            "name": "requiresReconsent",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "failedStep",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "blockNumber",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "blockTimestamp",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "steps",
            "type": "tuple[3]",
            "internalType": "struct SettlementPlan.Step[3]",
            "components": [
              {
                "name": "asset",
                "type": "uint8",
                "internalType": "enum EligibilityRegistry.Asset"
              },
              {
                "name": "from",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "to",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "amount",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "failure",
            "type": "uint8",
            "internalType": "enum MarketLens.MaterialFailure"
          },
          {
            "name": "availableAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "requiredAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "decision",
            "type": "tuple",
            "internalType": "struct TransferRules.MaterialDecision",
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
                "name": "primaryFailure",
                "type": "uint8",
                "internalType": "enum TransferRules.Failure"
              }
            ]
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "evaluateSettlement",
    "inputs": [
      {
        "name": "policy",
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
        "name": "snapshot",
        "type": "tuple",
        "internalType": "struct SettlementPreview.Snapshot",
        "components": [
          {
            "name": "positions",
            "type": "tuple[3][2]",
            "internalType": "struct SettlementPreview.Position[3][2]",
            "components": [
              {
                "name": "balance",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "groupBalance",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "allowance",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "contexts",
            "type": "tuple[3]",
            "internalType": "struct TransferRules.TransferContext[3]",
            "components": [
              {
                "name": "movement",
                "type": "tuple",
                "internalType": "struct TransferRules.Transfer",
                "components": [
                  {
                    "name": "asset",
                    "type": "uint8",
                    "internalType": "enum EligibilityRegistry.Asset"
                  },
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
                  },
                  {
                    "name": "fromBalance",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "recipientGroupBalance",
                    "type": "uint256",
                    "internalType": "uint256"
                  },
                  {
                    "name": "fixedSupply",
                    "type": "uint256",
                    "internalType": "uint256"
                  }
                ]
              },
              {
                "name": "from",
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
              },
              {
                "name": "to",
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
              },
              {
                "name": "origin",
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
              },
              {
                "name": "recipient",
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
              },
              {
                "name": "baseAt",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "timestamp",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          }
        ]
      },
      {
        "name": "steps",
        "type": "tuple[3]",
        "internalType": "struct SettlementPlan.Step[3]",
        "components": [
          {
            "name": "asset",
            "type": "uint8",
            "internalType": "enum EligibilityRegistry.Asset"
          },
          {
            "name": "from",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "to",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "amount",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "outputs": [],
    "stateMutability": "pure"
  },
  {
    "type": "function",
    "name": "market",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract Market"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "previewTrade",
    "inputs": [
      {
        "name": "candidateConfig",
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
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct MarketLens.TradePreview",
        "components": [
          {
            "name": "evaluatedConfigHash",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "observedActive",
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
            "name": "materialAllowed",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "administrativeCode",
            "type": "uint8",
            "internalType": "enum MarketLens.AdministrativeCode"
          },
          {
            "name": "requiresReconsent",
            "type": "bool",
            "internalType": "bool"
          },
          {
            "name": "failedStep",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "blockNumber",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "blockTimestamp",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "steps",
            "type": "tuple[3]",
            "internalType": "struct SettlementPlan.Step[3]",
            "components": [
              {
                "name": "asset",
                "type": "uint8",
                "internalType": "enum EligibilityRegistry.Asset"
              },
              {
                "name": "from",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "to",
                "type": "uint8",
                "internalType": "uint8"
              },
              {
                "name": "amount",
                "type": "uint256",
                "internalType": "uint256"
              }
            ]
          },
          {
            "name": "failure",
            "type": "uint8",
            "internalType": "enum MarketLens.MaterialFailure"
          },
          {
            "name": "availableAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "requiredAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "decision",
            "type": "tuple",
            "internalType": "struct TransferRules.MaterialDecision",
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
                "name": "primaryFailure",
                "type": "uint8",
                "internalType": "enum TransferRules.Failure"
              }
            ]
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "error",
    "name": "AllowanceTooLow",
    "inputs": [
      {
        "name": "step",
        "type": "uint8",
        "internalType": "uint8"
      },
      {
        "name": "availableAtoms",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "requiredAtoms",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "BalanceTooLow",
    "inputs": [
      {
        "name": "step",
        "type": "uint8",
        "internalType": "uint8"
      },
      {
        "name": "availableAtoms",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "requiredAtoms",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "InvalidCandidate",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidParticipants",
    "inputs": []
  },
  {
    "type": "error",
    "name": "LockMaturityOutOfRange",
    "inputs": []
  },
  {
    "type": "error",
    "name": "SettlementPolicyDenied",
    "inputs": [
      {
        "name": "step",
        "type": "uint8",
        "internalType": "uint8"
      },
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
    "name": "ZeroGrossQuote",
    "inputs": []
  }
] as const;
