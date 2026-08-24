# Instagram Carousel Maker — Product Plan

## Product Idea

A focused carousel-making app built with **React** and **Tailwind CSS**. It helps users turn their images into polished, consistently sized carousel slides for Instagram.

## Core Concept

Each carousel project begins with a **project-level aspect ratio**. This ratio becomes the fixed baseline for every slide in the project.

Users can then choose different **frame variations** for individual slides without changing the overall slide dimensions.

## Project Setup

### Aspect Ratios

Initial options:

- **Portrait — 4:5**
- **Square — 1:1**
- **Landscape — 1.91:1**
- **Story/Reel — 9:16**
- **Custom ratio** — possible future feature

### Expected Behavior

- All slides use the selected project ratio.
- Images and frames automatically adapt to the ratio.
- Changing the ratio updates the full project.
- The app warns users if changing the ratio may alter existing image crops.

For the MVP, prioritize **4:5**, **1:1**, and **9:16**.

## Frame Variations

A frame controls how images and text are arranged within a slide while preserving the project's aspect ratio.

### Single-Image Frames

- Full bleed
- Equal margins
- Polaroid style
- Image above, text below
- Text above, image below
- Centered image with whitespace
- Offset image

### Two-Image Frames

- Vertical split
- Horizontal split
- Large image with small supporting image
- Overlapping images
- Two stacked photos
- Before-and-after layout

### Multi-Image Frames

- Three-photo grid
- Four-photo grid
- Film strip
- Scrapbook
- Collage
- Hero image with supporting images

### Text-Focused Frames

- Cover or title
- Quote
- Location and date
- Chapter divider
- Closing message
- Call to action

## Frame Selection Flow

Frames should be grouped by content type:

- All
- 1 Photo
- 2 Photos
- 3 Photos
- 4+ Photos
- Text
- Collage

When a frame is selected:

1. The slide keeps the project's aspect ratio.
2. The required image slots are created.
3. Existing images are assigned to the new slots where possible.
4. Each image can be independently cropped and repositioned.
5. Empty slots display an **Add image** placeholder.

## Editor Layout

### Left Sidebar — Slides

- View slide thumbnails
- Add slide
- Duplicate slide
- Delete slide
- Reorder slides
- Apply a frame
- Copy styles between slides

### Center — Canvas

- Display the selected slide at the project ratio
- Add or replace images
- Reposition and crop images
- Zoom images
- Edit and position text
- Adjust frame spacing
- Change the background

### Right Sidebar — Properties

Controls change based on the selected element.

#### Frame Controls

- Frame variation
- Number of images
- Gap size
- Margin and padding
- Corner radius
- Border
- Background color

#### Image Controls

- Replace image
- Crop
- Zoom
- Rotate
- Flip
- Fit or fill
- Basic image adjustments

#### Text Controls

- Font
- Font size
- Weight
- Alignment
- Color
- Line spacing
- Letter spacing

## Product Model

The editor should keep these concepts separate:

### Aspect Ratio

Defines the dimensions of every slide in the project.

### Frame

Defines the arrangement of images and text within a slide.

### Theme

Defines the shared visual style of the carousel, including:

- Fonts
- Colors
- Backgrounds
- Borders
- Corner radius
- Spacing
- Shadows

This separation allows users to change individual frames without losing visual consistency across the carousel.

## User Journey

1. Create project
2. Choose an aspect ratio
3. Upload images
4. Add slides
5. Choose a frame for each slide
6. Arrange and crop images
7. Add or edit text
8. Apply a theme
9. Preview the carousel
10. Export all slides

## MVP Scope

The first version should include:

- Three primary aspect ratios: 4:5, 1:1, and 9:16
- Approximately 12–15 frame variations
- Support for one to four images per slide
- Image cropping, zooming, and repositioning
- Basic text editing
- Global background and spacing controls
- Slide duplication and reordering
- Carousel preview
- JPG and PNG export
- ZIP download containing all exported slides

## Suggested Technology Direction

- **React** — user interface
- **Tailwind CSS** — styling
- **Vite** — development and build tooling
- **Konva.js / React Konva** — interactive canvas editor
- **Zustand** — project and editor state
- **dnd-kit** — slide and image reordering
- **JSZip** — package exported slides into a ZIP file

## Recommended Next Step

Define the exact **first 12 frame variations**, including:

- Slot structure
- Default spacing
- Image behavior
- Text support
- How each frame adapts to 4:5, 1:1, and 9:16
