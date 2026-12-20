---
title: Taking a PyTorch Model from Python to iOS with Core ML
author: Konrad Zdeb
date: '2025-07-24'
slug: python-models-app
categories:
  - Swift and Apple Development
tags:
  - Swift
  - ML
  - Python
---

![The iOS app classifying a clothing image with Core ML](images/phonedemo.gif)

I wanted to see how much work was involved in taking a model trained in Python and using it in a Swift application. For this exercise I used Fashion-MNIST, a collection of 70,000 greyscale images of clothing, footwear and accessories. Each image is only 28 × 28 pixels. The interesting bit is making sure the model sees the same thing in both applications.

The [original project](https://github.com/konradzdeb/SwiftPythonML) includes the training script and the iOS app. I've updated the example below to check the conversion against a test image before opening Xcode.

## Model development

On a Mac with Python 3.12, create a virtual environment and install the packages used in this example.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install torch==2.7.0 torchvision==0.22.0 coremltools==9.0 \
  numpy==1.26.4 scikit-learn==1.5.1
```

Run the Python blocks in order in the same script. The first run downloads the dataset. `ToTensor()` takes the pixel values from 0–255 to 0–1. We'll need that detail again when we export the model.

```python
import coremltools as ct
import torch
import torch.nn as nn
import torch.optim as optim
from sklearn.metrics import classification_report
from torch.utils.data import DataLoader
from torchvision import datasets, transforms

transform = transforms.ToTensor()
train_set = datasets.FashionMNIST(
    root="./data", train=True, download=True, transform=transform,
)
test_set = datasets.FashionMNIST(
    root="./data", train=False, download=True, transform=transform,
)
FASHION_LABELS = train_set.classes
```

The network has two convolutional layers. Each pooling operation halves the width and height, leaving 64 feature maps of 7 × 7 pixels. The final layer returns one score for each of the ten categories.

```python
class SimpleCNN(nn.Module):
    def __init__(self):
        super().__init__()
        self.conv = nn.Sequential(
            nn.Conv2d(1, 32, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.MaxPool2d(2),
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.ReLU(),
            nn.MaxPool2d(2)
        )
        self.fc = nn.Sequential(
            nn.Flatten(),
            nn.Linear(64 * 7 * 7, 128),
            nn.ReLU(),
            nn.Linear(128, 10)
        )

    def forward(self, x):
        x = self.conv(x)
        return self.fc(x)


train_loader = DataLoader(train_set, batch_size=64, shuffle=True)
test_loader = DataLoader(test_set, batch_size=64, shuffle=False)

device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
model = SimpleCNN().to(device)
criterion = nn.CrossEntropyLoss()
optimizer = optim.Adam(model.parameters(), lr=0.001)

for epoch in range(5):
    model.train()
    for images, labels in train_loader:
        images, labels = images.to(device), labels.to(device)
        optimizer.zero_grad()
        outputs = model(images)
        loss = criterion(outputs, labels)
        loss.backward()
        optimizer.step()

model.eval()
all_preds = []
all_labels = []
with torch.no_grad():
    for images, labels in test_loader:
        images = images.to(device)
        outputs = model(images)
        preds = outputs.argmax(dim=1).cpu().numpy()
        all_preds.extend(preds)
        all_labels.extend(labels.numpy())
print(classification_report(all_labels, all_preds,
                            target_names=FASHION_LABELS))
```

## Converting to Core ML

The model was trained with `CrossEntropyLoss`, which takes raw scores. For export I add a softmax so that the [Core ML classifier](https://apple.github.io/coremltools/docs-guides/source/classifiers.html) receives probabilities. I move the network to the CPU and trace it with a single example in batch, channel, height, width order.

```python
classifier = nn.Sequential(model.cpu(), nn.Softmax(dim=1)).eval()
example_input = torch.rand(1, 1, 28, 28)
traced = torch.jit.trace(classifier, example_input)

mlmodel = ct.convert(
    traced,
    convert_to="mlprogram",
    inputs=[ct.ImageType(
        name="image",
        shape=example_input.shape,
        scale=1 / 255.0,
        color_layout=ct.colorlayout.GRAYSCALE,
    )],
    classifier_config=ct.ClassifierConfig(class_labels=FASHION_LABELS),
)
mlmodel.save("FashionMNISTClassifier.mlpackage")
```

Why specify [`ImageType`](https://apple.github.io/coremltools/docs-guides/source/image-inputs.html)? I want to pass a greyscale pixel buffer from Swift. The scaling lives in the exported model, so the app can supply the original byte values.

## Checking the conversion

A correct prediction and a correct conversion are two different things. If PyTorch mistakes a shirt for a coat, I'd expect the converted model to make precisely the same mistake. Here I take the first test image and compare the two predictions on macOS.

```python
image, target = test_set[0]
with torch.no_grad():
    index = classifier(image.unsqueeze(0)).argmax(dim=1).item()

original = FASHION_LABELS[index]
exported = ct.models.MLModel("FashionMNISTClassifier.mlpackage")
prediction = exported.predict({"image": transforms.ToPILImage()(image)})
print("Actual:", FASHION_LABELS[target])
print("PyTorch:", original)
print("Core ML:", prediction["classLabel"])
assert prediction["classLabel"] == original
```

On a test run the model achieved 91% accuracy on the 10,000 test images. The first image produced the following output. Training starts from random weights, so your results may vary.

```text
Actual: Ankle boot
PyTorch: Ankle boot
Core ML: Ankle boot
```

This is a quick check of the input format and label mapping. For a deployment I'd repeat it across the test set and inspect cases where the top two scores are very close.

## Use in Swift

Drag `FashionMNISTClassifier.mlpackage` into Xcode and add it to the app target. With Core ML code generation enabled, Xcode generates the model and input classes. The view model calls `prediction(input:)` and publishes the winning label.

```swift
import Combine
import CoreML
import Foundation
import UIKit

class ModelViewModel: ObservableObject {
    @Published var predictedLabel: String = "No prediction yet"

    private let model: FashionMNISTClassifier

    init?() {
        guard let model = try? FashionMNISTClassifier(
            configuration: .init()) else {
            return nil
        }
        self.model = model
    }

    func predict(from image: UIImage) {
        guard let resized = ImagePreprocessor.preprocess(image) else {
            predictedLabel = "Preprocessing failed"
            return
        }

        let input = FashionMNISTClassifierInput(image: resized)

        guard let result = try? model.prediction(input: input) else {
            predictedLabel = "Prediction failed"
            return
        }

        predictedLabel = result.classLabel
    }
}
```

## Image pre-processing

The app needs a 28 × 28, single-channel buffer. The context writes into the buffer, so I lock it for writing and use `defer` to unlock it on every return path.

```swift
import UIKit
import CoreML

struct ImagePreprocessor {
    static func preprocess(_ image: UIImage) -> CVPixelBuffer? {
        let width = 28
        let height = 28
        var pixelBuffer: CVPixelBuffer?
        let attrs = [
            kCVPixelBufferCGImageCompatibilityKey: true,
            kCVPixelBufferCGBitmapContextCompatibilityKey: true
        ] as CFDictionary

        let status = CVPixelBufferCreate(
            kCFAllocatorDefault, width, height,
            kCVPixelFormatType_OneComponent8, attrs, &pixelBuffer
        )
        guard status == kCVReturnSuccess, let buffer = pixelBuffer,
              CVPixelBufferLockBaseAddress(buffer, []) == kCVReturnSuccess
        else { return nil }
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }

        guard let pixels = CVPixelBufferGetBaseAddress(buffer),
              let cgImage = image.cgImage,
              let context = CGContext(
                  data: pixels, width: width, height: height,
                  bitsPerComponent: 8,
                  bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                  space: CGColorSpaceCreateDeviceGray(),
                  bitmapInfo: CGImageAlphaInfo.none.rawValue
              )
        else { return nil }

        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))
        return buffer
    }
}
```

## A word of caution

Fashion-MNIST images show a centred item on a dark background. The [original Python tests](https://github.com/konradzdeb/SwiftPythonML/blob/HEAD/PythonMLModel/tests/test_model.py) invert the colours of the sample photographs. The Swift code above simply draws the image as supplied. A black shoe on a white background will therefore reach the model quite differently in the two cases. For a camera app I'd handle orientation, cropping and background consistently and test the same photographs on both sides.

For this app I wanted Xcode to generate the Swift interface. If you want to deploy through the PyTorch runtime instead, the [PyTorch project now points to ExecuTorch](https://docs.pytorch.org/tutorials/recipes/mobile_interpreter.html) for mobile development.
