// Gerado de artefatos Foundry por scripts/generate-transfer-abis.mjs.

export const marketAbi = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "base",
        "type": "address",
        "internalType": "contract RestrictedCurrency"
      },
      {
        "name": "quote",
        "type": "address",
        "internalType": "contract RestrictedCurrency"
      },
      {
        "name": "treasury_",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "reference_",
        "type": "tuple",
        "internalType": "struct MarketBook.ReferenceQuote",
        "components": [
          {
            "name": "id",
            "type": "bytes32",
            "internalType": "bytes32"
          },
          {
            "name": "rateMicros",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "observedAt",
            "type": "uint64",
            "internalType": "uint64"
          }
        ]
      },
      {
        "name": "economics",
        "type": "tuple",
        "internalType": "struct MarketPricing.Config",
        "components": [
          {
            "name": "version",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "cycleStartsAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "cycleDurationSeconds",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "spreadBps",
            "type": "uint16",
            "internalType": "uint16"
          },
          {
            "name": "earlyPenaltyBps",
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
    "name": "ECONOMICS_DOMAIN",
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
    "name": "TERMS_DOMAIN",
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
    "name": "acceptProposal",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "expectedPolicy",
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
        "name": "expectedTermsHash",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "baseToken",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract RestrictedCurrency"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "cancelOffer",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "createOffer",
    "inputs": [
      {
        "name": "baseAmountAtoms",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "expiresAt",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "expectedPolicy",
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
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "createProposal",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "bidRateMicros",
        "type": "uint256",
        "internalType": "uint256"
      },
      {
        "name": "requestedExpiresAt",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "expectedPolicy",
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
        "name": "proposalId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "cycleStartsAt",
    "inputs": [],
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
    "name": "earlyPenaltyBps",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint16",
        "internalType": "uint16"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "economicWindowEnd",
    "inputs": [],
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
    "name": "economicsHash",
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
    "name": "economicsVersion",
    "inputs": [],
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
    "name": "getOffer",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct MarketBook.Offer",
        "components": [
          {
            "name": "id",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "seller",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "baseToken",
            "type": "address",
            "internalType": "contract RestrictedCurrency"
          },
          {
            "name": "quoteToken",
            "type": "address",
            "internalType": "contract RestrictedCurrency"
          },
          {
            "name": "baseAmountAtoms",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "referenceQuote",
            "type": "tuple",
            "internalType": "struct MarketBook.ReferenceQuote",
            "components": [
              {
                "name": "id",
                "type": "bytes32",
                "internalType": "bytes32"
              },
              {
                "name": "rateMicros",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "observedAt",
                "type": "uint64",
                "internalType": "uint64"
              }
            ]
          },
          {
            "name": "expiresAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "offeredPolicyRef",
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
            "name": "nonce",
            "type": "uint256",
            "internalType": "uint256"
          }
        ]
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "getProposal",
    "inputs": [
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
        "internalType": "struct MarketBook.Proposal",
        "components": [
          {
            "name": "id",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "offerId",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "buyer",
            "type": "address",
            "internalType": "address"
          },
          {
            "name": "bidRateMicros",
            "type": "uint256",
            "internalType": "uint256"
          },
          {
            "name": "expiresAt",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "consentedPolicyRef",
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
            "name": "terms",
            "type": "tuple",
            "internalType": "struct MarketBook.ProposalTerms",
            "components": [
              {
                "name": "grossQuoteAtoms",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "spreadAtoms",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "penaltyAtoms",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "sellerNetAtoms",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "totalBuyerAtoms",
                "type": "uint256",
                "internalType": "uint256"
              },
              {
                "name": "economicsVersion",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "economicsHash",
                "type": "bytes32",
                "internalType": "bytes32"
              },
              {
                "name": "economicWindowEnd",
                "type": "uint64",
                "internalType": "uint64"
              },
              {
                "name": "sellerEpochs",
                "type": "tuple",
                "internalType": "struct MarketBook.PartyEpochs",
                "components": [
                  {
                    "name": "groupEpoch",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "walletEpoch",
                    "type": "uint64",
                    "internalType": "uint64"
                  }
                ]
              },
              {
                "name": "buyerEpochs",
                "type": "tuple",
                "internalType": "struct MarketBook.PartyEpochs",
                "components": [
                  {
                    "name": "groupEpoch",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "walletEpoch",
                    "type": "uint64",
                    "internalType": "uint64"
                  }
                ]
              },
              {
                "name": "treasuryEpochs",
                "type": "tuple",
                "internalType": "struct MarketBook.PartyEpochs",
                "components": [
                  {
                    "name": "groupEpoch",
                    "type": "uint64",
                    "internalType": "uint64"
                  },
                  {
                    "name": "walletEpoch",
                    "type": "uint64",
                    "internalType": "uint64"
                  }
                ]
              },
              {
                "name": "termsHash",
                "type": "bytes32",
                "internalType": "bytes32"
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
    "name": "offerStatus",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint8",
        "internalType": "enum MarketBook.OfferStatus"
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
    "name": "proposalStatus",
    "inputs": [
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
        "type": "uint8",
        "internalType": "enum MarketBook.ProposalStatus"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "quoteToken",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract RestrictedCurrency"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "referenceObservedAt",
    "inputs": [],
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
    "name": "referenceQuoteId",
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
    "name": "referenceRateMicros",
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
    "name": "rejectProposal",
    "inputs": [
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
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "spreadBps",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint16",
        "internalType": "uint16"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "treasury",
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
    "name": "withdrawProposal",
    "inputs": [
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
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "event",
    "name": "OfferCancelled",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "OfferCreated",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "seller",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "ProposalCreated",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": true,
        "internalType": "address"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "ProposalRejected",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "ProposalWithdrawn",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TradeSettled",
    "inputs": [
      {
        "name": "offerId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "proposalId",
        "type": "uint256",
        "indexed": true,
        "internalType": "uint256"
      },
      {
        "name": "termsHash",
        "type": "bytes32",
        "indexed": true,
        "internalType": "bytes32"
      },
      {
        "name": "seller",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "buyer",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "treasury",
        "type": "address",
        "indexed": false,
        "internalType": "address"
      },
      {
        "name": "baseAmountAtoms",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "sellerNetAtoms",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "treasuryAtoms",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      }
    ],
    "anonymous": false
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
    "name": "BuyerUnlinked",
    "inputs": []
  },
  {
    "type": "error",
    "name": "EconomicWindowChanged",
    "inputs": []
  },
  {
    "type": "error",
    "name": "EconomicWindowOutOfRange",
    "inputs": []
  },
  {
    "type": "error",
    "name": "EligibilityChanged",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidAmount",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidEconomics",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidExpiry",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidPair",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidReferenceQuote",
    "inputs": []
  },
  {
    "type": "error",
    "name": "InvalidTreasury",
    "inputs": []
  },
  {
    "type": "error",
    "name": "LockMaturityOutOfRange",
    "inputs": []
  },
  {
    "type": "error",
    "name": "OfferTerminal",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ParticipantUnlinked",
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
    "name": "PolicyChanged",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ProposalTerminal",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ReentrancyGuardReentrantCall",
    "inputs": []
  },
  {
    "type": "error",
    "name": "SafeERC20FailedOperation",
    "inputs": [
      {
        "name": "token",
        "type": "address",
        "internalType": "address"
      }
    ]
  },
  {
    "type": "error",
    "name": "SameGroup",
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
    "name": "TermsChanged",
    "inputs": []
  },
  {
    "type": "error",
    "name": "Unauthorized",
    "inputs": []
  },
  {
    "type": "error",
    "name": "UnknownOffer",
    "inputs": []
  },
  {
    "type": "error",
    "name": "UnknownProposal",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ZeroGrossQuote",
    "inputs": []
  }
] as const;
