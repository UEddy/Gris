// Generated from contracts/src/GrisScorecard.sol (forge inspect GrisScorecard abi). Do not edit by hand.
export const SCORECARD_ABI = [
  {
    "type": "constructor",
    "inputs": [
      {
        "name": "watcher_",
        "type": "address",
        "internalType": "address"
      },
      {
        "name": "verdictCircuits_",
        "type": "address",
        "internalType": "contract ITapeOutCircuits"
      },
      {
        "name": "verdictCircuitId_",
        "type": "uint256",
        "internalType": "uint256"
      }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "DEGRADED",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint8",
        "internalType": "uint8"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "DOWN",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint8",
        "internalType": "uint8"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "HEALTHY",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint8",
        "internalType": "uint8"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "MAX_BATCH",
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
    "name": "batchCount",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "evidenceOf",
    "inputs": [
      {
        "name": "epoch",
        "type": "uint32",
        "internalType": "uint32"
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
    "name": "history",
    "inputs": [
      {
        "name": "node",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "fromEpoch",
        "type": "uint32",
        "internalType": "uint32"
      },
      {
        "name": "count",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "outputs": [
      {
        "name": "out",
        "type": "tuple[]",
        "internalType": "struct GrisScorecard.Record[]",
        "components": [
          {
            "name": "epoch",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "bits",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "state",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "verdict",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "objectsChecked",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "objectsOk",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "latencyMs",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "writtenAt",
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
    "name": "lastEpoch",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "lastEpochOf",
    "inputs": [
      {
        "name": "node",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "latest",
    "inputs": [
      {
        "name": "node",
        "type": "uint64",
        "internalType": "uint64"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct GrisScorecard.Record",
        "components": [
          {
            "name": "epoch",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "bits",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "state",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "verdict",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "objectsChecked",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "objectsOk",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "latencyMs",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "writtenAt",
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
    "name": "recordOf",
    "inputs": [
      {
        "name": "node",
        "type": "uint64",
        "internalType": "uint64"
      },
      {
        "name": "epoch",
        "type": "uint32",
        "internalType": "uint32"
      }
    ],
    "outputs": [
      {
        "name": "",
        "type": "tuple",
        "internalType": "struct GrisScorecard.Record",
        "components": [
          {
            "name": "epoch",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "bits",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "state",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "verdict",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "objectsChecked",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "objectsOk",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "latencyMs",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "writtenAt",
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
    "name": "verdictCircuitId",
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
    "name": "verdictCircuits",
    "inputs": [],
    "outputs": [
      {
        "name": "",
        "type": "address",
        "internalType": "contract ITapeOutCircuits"
      }
    ],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "watcher",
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
    "name": "writeEpoch",
    "inputs": [
      {
        "name": "epoch",
        "type": "uint32",
        "internalType": "uint32"
      },
      {
        "name": "batch",
        "type": "tuple[]",
        "internalType": "struct GrisScorecard.RecordIn[]",
        "components": [
          {
            "name": "node",
            "type": "uint64",
            "internalType": "uint64"
          },
          {
            "name": "bits",
            "type": "uint8",
            "internalType": "uint8"
          },
          {
            "name": "objectsChecked",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "objectsOk",
            "type": "uint32",
            "internalType": "uint32"
          },
          {
            "name": "latencyMs",
            "type": "uint32",
            "internalType": "uint32"
          }
        ]
      },
      {
        "name": "evidence",
        "type": "bytes32",
        "internalType": "bytes32"
      }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "event",
    "name": "EpochWritten",
    "inputs": [
      {
        "name": "epoch",
        "type": "uint32",
        "indexed": true,
        "internalType": "uint32"
      },
      {
        "name": "records",
        "type": "uint256",
        "indexed": false,
        "internalType": "uint256"
      },
      {
        "name": "evidence",
        "type": "bytes32",
        "indexed": false,
        "internalType": "bytes32"
      }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "NodeRecorded",
    "inputs": [
      {
        "name": "node",
        "type": "uint64",
        "indexed": true,
        "internalType": "uint64"
      },
      {
        "name": "epoch",
        "type": "uint32",
        "indexed": true,
        "internalType": "uint32"
      },
      {
        "name": "bits",
        "type": "uint8",
        "indexed": false,
        "internalType": "uint8"
      },
      {
        "name": "state",
        "type": "uint8",
        "indexed": false,
        "internalType": "uint8"
      },
      {
        "name": "verdict",
        "type": "uint8",
        "indexed": false,
        "internalType": "uint8"
      }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "BadBits",
    "inputs": [
      {
        "name": "bits",
        "type": "uint8",
        "internalType": "uint8"
      }
    ]
  },
  {
    "type": "error",
    "name": "BadCircuitOutput",
    "inputs": []
  },
  {
    "type": "error",
    "name": "BadCounts",
    "inputs": [
      {
        "name": "objectsChecked",
        "type": "uint32",
        "internalType": "uint32"
      },
      {
        "name": "objectsOk",
        "type": "uint32",
        "internalType": "uint32"
      }
    ]
  },
  {
    "type": "error",
    "name": "BatchTooLarge",
    "inputs": [
      {
        "name": "size",
        "type": "uint256",
        "internalType": "uint256"
      }
    ]
  },
  {
    "type": "error",
    "name": "DuplicateNode",
    "inputs": [
      {
        "name": "node",
        "type": "uint64",
        "internalType": "uint64"
      }
    ]
  },
  {
    "type": "error",
    "name": "EmptyBatch",
    "inputs": []
  },
  {
    "type": "error",
    "name": "EpochNotAfterLast",
    "inputs": [
      {
        "name": "epoch",
        "type": "uint32",
        "internalType": "uint32"
      },
      {
        "name": "lastEpoch",
        "type": "uint32",
        "internalType": "uint32"
      }
    ]
  },
  {
    "type": "error",
    "name": "NotWatcher",
    "inputs": []
  },
  {
    "type": "error",
    "name": "ZeroAddress",
    "inputs": []
  }
] as const;
