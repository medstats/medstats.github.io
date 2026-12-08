// Ark+ 6-head classifier map (52 logits total, zero-based offsets).
// Matches Ark6-Swin-Large-768-fp32.onnx output tensor `logits` of shape [1, 52].
var ARK_HEADS = [
  {
    id: "mimic",
    name: "MIMIC-CXR",
    offset: 0,
    count: 14,
    labels: [
      "Atelectasis",
      "Cardiomegaly",
      "Consolidation",
      "Edema",
      "Enlarged Cardiomediastinum",
      "Fracture",
      "Lung Lesion",
      "Lung Opacity",
      "No Finding",
      "Pleural Effusion",
      "Pleural Other",
      "Pneumonia",
      "Pneumothorax",
      "Support Devices"
    ]
  },
  {
    id: "chexpert",
    name: "CheXpert",
    offset: 14,
    count: 14,
    labels: [
      "No Finding",
      "Enlarged Cardiomediastinum",
      "Cardiomegaly",
      "Lung Opacity",
      "Lung Lesion",
      "Edema",
      "Consolidation",
      "Pneumonia",
      "Atelectasis",
      "Pneumothorax",
      "Pleural Effusion",
      "Pleural Other",
      "Fracture",
      "Support Devices"
    ]
  },
  {
    id: "chestxray14",
    name: "ChestX-ray14",
    offset: 28,
    count: 14,
    labels: [
      "Atelectasis",
      "Cardiomegaly",
      "Effusion",
      "Infiltration",
      "Mass",
      "Nodule",
      "Pneumonia",
      "Pneumothorax",
      "Consolidation",
      "Edema",
      "Emphysema",
      "Fibrosis",
      "Pleural Thickening",
      "Hernia"
    ]
  },
  {
    id: "rsna",
    name: "RSNA Pneumonia",
    offset: 42,
    count: 3,
    labels: [
      "Normal",
      "No Lung Opacity/Not Normal",
      "Lung Opacity"
    ]
  },
  {
    id: "vindr",
    name: "VinDr-CXR",
    offset: 45,
    count: 6,
    labels: [
      "PE",
      "Lung tumor",
      "Pneumonia",
      "Tuberculosis",
      "Other diseases",
      "No finding"
    ]
  },
  {
    id: "shenzhen",
    name: "Shenzhen",
    offset: 51,
    count: 1,
    labels: [
      "TB"
    ]
  }
];

var ARK_TOTAL_LOGITS = 52;
