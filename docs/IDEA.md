# Softani — Product & Technical Specification

**Document type:** Product and Technical Specification  
**Project:** Softani  
**Status:** Concept / Planning  
**License:** MIT (proposed)  
**Platform:** Browser-based application  
**Stack:** Vue 3, TypeScript, Node.js  
**External dependency:** FFmpeg for video encoding

---

## 1. Overview

Softani is an open-source, multi-mode 2D creative application for designing visual objects and producing animations.

Rather than being a general-purpose image editor or a conventional animation editor, Softani provides multiple specialized working modes that share one underlying project system.

The two initial modes are:

1. **Designer Mode** — Create, edit, organize, and export reusable visual objects.
2. **Animator Mode** — Arrange objects into scenes, animate them using keyframes, control cameras, and export videos or animated images.

The application should be designed to support additional modes in the future.

### 1.1 Core Philosophy

Softani separates the creation of visual assets from the animation of those assets.

A user might create a character in Designer Mode, export it as an object, and then use that object in Animator Mode.

Alternatively, the user may work with both modes inside the same project.

The application should provide a consistent object model across its modes.

### 1.2 Design Principles

- Animation and visual-object creation are the primary purposes.
- Each mode has a specialized interface and workflow.
- All modes share the same underlying project and object system.
- Objects should be reusable across projects and modes.
- The canvas should support effectively unlimited workspace dimensions.
- Animation should be deterministic and keyframe-driven.
- Projects should be portable and self-contained.
- The architecture should allow additional modes in the future.

---

## 2. Application Modes

Softani should support multiple modes, each representing a different creative workflow.

Modes are not separate applications. They are different environments operating on shared project data.

### 2.1 Designer Mode

**Purpose:** Create and edit visual objects.

Designer Mode focuses on object construction rather than animation timelines.

Users should be able to:

- Create new objects.
- Draw shapes.
- Import images.
- Edit object appearance.
- Arrange object components.
- Organize objects into groups.
- Define object properties.
- Create character structures.
- Prepare objects for animation.
- Export individual objects or reusable object packages.

The interface should prioritize the design canvas, drawing tools, object hierarchy, and properties inspector.

#### Designer Mode Export

The primary output of Designer Mode is an object rather than a finished video.

An exported object should preserve its relevant structure and properties, potentially including:

- Object metadata
- Geometry
- Images and textures
- Child objects
- Group hierarchy
- Transform information
- Character skeletons, if present
- Mesh data, if present
- Other supported object-specific properties

The export should produce reusable, editable object data rather than only a flattened image.

Possible export formats include:

- Softani-native object format (`.ffobj`, proposed)
- PNG for rasterized output
- SVG for supported vector objects

The native object format should be the primary option for transferring editable objects between Softani projects.

### 2.2 Animator Mode

**Purpose:** Create animations using objects.

Animator Mode focuses on arranging objects in scenes and controlling their properties over time.

Users should be able to:

- Add objects to a scene.
- Import objects created in Designer Mode.
- Arrange objects on the scene canvas.
- Create groups and hierarchies.
- Animate object properties.
- Create and reuse character poses.
- Animate character skeletons.
- Animate the camera.
- Preview animations.
- Export finished animations.

The interface should prioritize the scene viewport, timeline, animation tracks, object hierarchy, and playback controls.

#### Animator Mode Export

The primary output of Animator Mode is animated media.

Supported output formats should include:

- MP4
- GIF
- WebM
- PNG image sequences

MP4 and GIF are initial priorities. Additional formats can be implemented later.

### 2.3 Future Modes

The architecture should support more modes without requiring changes to the underlying project format.

Potential future modes include:

| Mode | Purpose |
|---|---|
| Storyboard Mode | Arrange scenes, shots, and visual sequences |
| Rigging Mode | Specialized character skeleton and mesh editing |
| Preview Mode | Review animations without editing controls |

These are possible extensions, not requirements for the initial release.

### 2.4 Switching Modes

Users should be able to switch between available modes within a project.

Switching modes should not create duplicate projects or unnecessarily duplicate object data.

For example:

1. Open a project.
2. Enter Designer Mode.
3. Create a character object.
4. Save the project.
5. Switch to Animator Mode.
6. Add the character to a scene.
7. Animate it.
8. Export the animation.

Each mode should expose the relevant tools while keeping shared project data accessible.

---

## 3. Platform and Technology

### 3.1 Application Platform

Softani will initially run in a browser through a locally hosted Node.js application.

The frontend will be served locally, while a Node.js runtime handles filesystem operations, project archives, and external processes.

This avoids requiring Electron initially.

### 3.2 Technology Stack

| Component | Technology |
|---|---|
| Frontend | Vue 3 |
| Language | TypeScript |
| Build system | Vite |
| Local runtime | Node.js |
| Rendering | WebGL |
| UI overlays | HTML / CSS / Canvas 2D |
| Animation engine | Custom TypeScript engine |
| Project storage | ZIP archive |
| Video encoding | FFmpeg |

The animation engine, object model, project system, and rendering system should remain independent of Vue components.

### 3.3 Runtime Responsibilities

**Browser frontend:**
- Mode interfaces
- Canvas interaction
- Object editing
- Timeline editing
- Animation preview
- Properties panels

**Node.js runtime:**
- Project file access
- ZIP creation and extraction
- Asset management
- Local filesystem operations
- FFmpeg execution
- Export management

The browser frontend must not assume it can execute FFmpeg or access arbitrary local filesystem paths directly.

---

## 4. Project System

A Softani project is the central container for all creative work.

The proposed project extension is:

**`.ffproj`**

Internally, a project is a ZIP archive containing project metadata, objects, scenes, animations, and assets.

A project may contain work created in multiple modes.

### 4.1 Project Creation

When creating a project, users should be able to configure:

- Project name
- Default dimensions
- Frame rate
- Background
- Initial mode

The initial mode determines which workspace opens first, not which features the project can ever use.

### 4.2 Project Structure

Proposed archive structure:

```text
MyProject.ffproj
│
├── project.json
├── metadata.json
│
├── objects/
│   ├── character_001.json
│   ├── background_001.json
│   └── group_001.json
│
├── scenes/
│   └── main.scene.json
│
├── animations/
│   ├── walking.animation.json
│   └── camera.animation.json
│
├── assets/
│   ├── images/
│   ├── audio/
│   ├── fonts/
│   └── textures/
│
└── thumbnails/
    └── preview.png
```

The structure is a starting proposal and may evolve.

### 4.3 Project Metadata

Project metadata should include:

- Application version
- Project format version
- Creation date
- Last modified date
- Project thumbnail
- Default mode

### 4.4 Object Portability

Objects should be reusable independently of their original project.

The proposed `.ffobj` format should package an object's definition and required assets.

An object imported into another project should retain its supported structure, appearance, and properties.

---

## 5. Scene and Canvas System

The application should use a shared canvas and object representation wherever possible.

The canvas is an effectively infinite two-dimensional workspace.

It should support:

- Panning
- Zooming
- Object selection
- Dragging
- Rotation
- Scaling
- Multi-object selection
- Grid and snapping
- Selection boundaries

### 5.1 World Coordinates

Objects should use scene coordinates rather than screen pixels.

An example position:

```json
{
    "x": 250,
    "y": 120
}
```

### 5.2 Camera

Animator Mode should provide an independently animated camera.

Camera properties:

- Position X
- Position Y
- Zoom
- Rotation
- Viewport width
- Viewport height

The camera controls the composition of the final exported animation.

Camera movements should be defined through keyframes just like object movements.

---

## 6. Object System

An object is a reusable visual entity within Softani.

Objects should have a shared base structure, with specialized data depending on their type.

### 6.1 Object Types

| Type | Description |
|---|---|
| Character | Rigged or deformable character |
| Image | Imported image |
| Shape | Geometric or vector shape |
| Text | Editable text |
| Background | Scene background |
| Group | Container for other objects |
| Camera | Animated scene camera |

### 6.2 Common Properties

```json
{
    "id": "object_001",
    "name": "Character",
    "type": "character",
    "parentId": null,
    "transform": {
        "x": 100,
        "y": 200,
        "rotation": 0,
        "scaleX": 1,
        "scaleY": 1
    },
    "visible": true,
    "locked": false,
    "opacity": 1
}
```

### 6.3 Hierarchy and Groups

Objects may contain other objects.

A group can contain images, shapes, characters, or other groups.

Children use local coordinates relative to their parent.

\[
T_{\text{world}} =
T_{\text{parent}} \times T_{\text{local}}
\]

This allows parent transformations to affect their children.

---

## 7. Character Creation and Rigging

Character creation should be available in Designer Mode, while character animation should be available in Animator Mode.

### 7.1 Character Construction

Users should be able to create characters using:

- Drawing tools
- Imported images
- Vector shapes
- Individual body components

The objective is to produce an editable character object that can later be animated.

### 7.2 Image-Based Character Import

Users should be able to import a static PNG character template.

The image can then become the basis for a deformable mesh.

Possible operations:

- Mesh creation
- Vertex editing
- Joint placement
- Bone creation
- Weight assignment

### 7.3 Mesh

A mesh consists of vertices, triangles, texture coordinates, and skinning weights.

### 7.4 Skeleton

A skeleton defines the character's joints and bones.

Possible joints include:

- Root
- Spine
- Neck
- Head
- Shoulders
- Elbows
- Wrists
- Hips
- Knees
- Ankles

### 7.5 Skinning

Mesh vertices should be influenced by one or more bones.

The weights should be normalized:

\[
\sum_{i=1}^{n} w_i = 1
\]

A simplified linear blend skinning equation is:

\[
v' = \sum_{i=1}^{n} w_i T_i v
\]

Where \(v\) is the original vertex, \(v'\) is the deformed vertex, \(w_i\) is a bone influence weight, and \(T_i\) is a bone transformation.

### 7.6 Reusable Character Data

Character skeletons, meshes, and related properties should be stored as part of the character object.

This allows the character to be exported from Designer Mode and imported into Animator Mode without rebuilding its structure.

---

## 8. Animation System

Animation functionality primarily belongs to Animator Mode.

### 8.1 Poses

A pose is a reusable arrangement of a character's joints.

Examples:

- Standing
- Walking
- Running
- Sitting
- Waving
- Jumping

Poses should be stored with the character object or in reusable animation resources.

### 8.2 Keyframes

A keyframe defines a property's value at a specific frame.

```json
{
    "frame": 30,
    "property": "transform.rotation",
    "value": 45,
    "interpolation": "linear"
}
```

Supported properties may include:

- Position
- Rotation
- Scale
- Opacity
- Camera properties
- Bone transformations

### 8.3 Animation Clips

An animation clip contains keyframes for one or more properties.

Examples:

- Walking
- Running
- Waving
- Camera movement
- Object rotation

Clips should eventually support duplication and reuse.

### 8.4 Timeline

The timeline should display:

- Objects
- Animation tracks
- Property tracks
- Keyframes
- Current frame
- Playback range
- Frame rate

Users should be able to add, remove, move, copy, and edit keyframes.

### 8.5 Interpolation

Initial interpolation modes:

- Step
- Linear
- Ease In
- Ease Out
- Ease In Out

Linear interpolation:

\[
v(t) = v_0 + (v_1-v_0)t
\]

More advanced interpolation, such as Bézier curves, can be introduced later.

### 8.6 Playback

Animator Mode should provide:

- Play
- Pause
- Stop
- Previous frame
- Next frame
- First frame
- Last frame
- Playback speed

The Space key should toggle playback.

---

## 9. Animation Engine

The animation engine should be independent of the UI.

Its responsibilities include:

1. Loading scene data.
2. Evaluating animation tracks.
3. Resolving keyframes.
4. Interpolating properties.
5. Calculating hierarchical transformations.
6. Updating character skeletons.
7. Deforming character meshes.
8. Evaluating camera transformations.
9. Producing renderable scene state.

A conceptual API:

```typescript
engine.evaluateFrame(frameNumber);
```

The engine should evaluate a requested frame independently instead of relying only on accumulated frame-by-frame changes.

A given project and frame number should produce the same scene state.

This is essential for accurate timeline scrubbing and video export.

---

## 10. Rendering System

The rendering system should be independent of both the animation engine and the Vue interface.

The engine evaluates scene state; the renderer converts it into pixels.

### 10.1 Editor Rendering

The editor may display:

- Objects
- Meshes
- Skeletons
- Selection boundaries
- Transformation handles
- Camera boundaries
- Grids and guides

Editing overlays should not appear in exported media.

### 10.2 Export Rendering

Export rendering should use the same scene evaluation logic as playback.

The export system should render through the selected camera and output dimensions.

Designer Mode should also be able to render individual objects for supported raster or vector exports.

---

## 11. Export System

Softani should provide mode-specific export workflows.

### 11.1 Designer Mode Exports

Primary output: reusable objects.

Proposed formats:

| Format | Purpose |
|---|---|
| `.ffobj` | Editable native Softani object |
| PNG | Rasterized image |
| SVG | Supported vector objects |

The native object format should preserve editable structure wherever possible.

### 11.2 Animator Mode Exports

Primary output: animated media.

Proposed formats:

| Format | Purpose |
|---|---|
| MP4 | Standard video output |
| GIF | Animated image |
| WebM | Web video |
| PNG sequence | Individual animation frames |

### 11.3 Video Export Pipeline

1. Read export settings.
2. Determine the frame range.
3. Evaluate the animation engine for each frame.
4. Render through the camera.
5. Generate image frames.
6. Pass the frames to FFmpeg.
7. Encode the output.
8. Save the resulting media file.

For a 10-second animation at 30 FPS:

\[
N = 10 \times 30 = 300 \text{ frames}
\]

### 11.4 FFmpeg Integration

Node.js should manage FFmpeg execution.

The frontend should be able to:

- Start an export.
- Receive progress updates.
- Cancel an export.
- Retrieve the output.
- Display errors.

Temporary export files should be cleaned up safely.

---

## 12. Asset Management

Assets should be stored within the project archive.

Supported asset categories may include:

- Images
- Audio
- Fonts
- Textures

Users should be able to import, preview, replace, reuse, and remove assets.

Objects should reference project-managed assets rather than relying on external absolute paths.

---

## 13. User Interface

The interface should adapt to the currently selected mode.

### 13.1 Mode Selection

Users should be able to switch between modes through a visible mode selector.

Each mode should provide its own workspace while sharing project-level navigation and data.

### 13.2 Designer Mode Interface

Primary panels:

- Design canvas
- Drawing toolbar
- Object hierarchy
- Properties inspector
- Asset panel

The timeline should not occupy the primary workspace in Designer Mode unless a future feature requires it.

### 13.3 Animator Mode Interface

Primary panels:

- Scene viewport
- Camera viewport
- Object hierarchy
- Properties inspector
- Animation timeline
- Playback controls

### 13.4 Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| Space | Play / Pause |
| Ctrl + S | Save |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| Delete | Remove selected object |
| Ctrl + D | Duplicate |
| Ctrl + A | Select all |
| Escape | Clear selection |

### 13.5 Undo and Redo

Undo and redo should work across editing operations.

Examples:

- Object creation
- Object deletion
- Transformations
- Grouping
- Keyframe editing
- Pose modifications
- Timeline changes

---

## 14. Development Roadmap

### Phase 1 — Foundation

- Vue 3 and TypeScript setup
- Node.js local runtime
- Workspace shell
- Shared project model
- Mode selection
- Project creation and loading

### Phase 2 — Designer Mode

- Infinite canvas
- Basic drawing tools
- Image importing
- Shape creation
- Object selection
- Transformations
- Object hierarchy
- Basic object export

### Phase 3 — Object System

- Shared object definitions
- Groups and hierarchy
- Local and world transformations
- Object serialization
- `.ffobj` format
- Object importing

### Phase 4 — Animator Mode

- Scene viewport
- Camera system
- Object placement
- Timeline
- Keyframes
- Interpolation
- Playback

### Phase 5 — Animation Export

- Frame rendering
- PNG sequence generation
- FFmpeg integration
- MP4 export
- GIF export

### Phase 6 — Character System

- Character objects
- Character image import
- Mesh creation
- Skeletons and joints
- Bone transformations
- Skinning
- Weight editing
- Reusable poses

### Phase 7 — Project Refinement

- Undo and redo
- Improved performance
- Better asset management
- Project validation
- Format versioning
- Documentation

### Phase 8 — Future Modes

- Storyboard Mode
- Specialized Rigging Mode
- Additional export workflows

---

## 15. Initial Release Scope

The first usable version should prioritize a complete workflow across both initial modes.

### Designer Mode

- Create objects
- Import images
- Draw basic shapes
- Edit object properties
- Group objects
- Export reusable objects

### Animator Mode

- Import reusable objects
- Arrange objects in scenes
- Animate position and rotation
- Use a timeline
- Preview animations
- Animate the camera
- Export MP4 and GIF

### Shared Features

- Project creation
- Project saving and loading
- Shared object system
- Asset management
- Undo and redo foundations

Advanced skeletal rigging and mesh deformation can follow once the core system works.

---

## 16. Non-Goals

Softani is not initially intended to become:

- A general-purpose photo editor.
- A complete vector illustration suite.
- A 3D modeling application.
- A full video editing application.
- A digital audio workstation.
- A general-purpose compositing application.

Its focus remains visual-object creation and 2D animation.

---

## 17. Engineering Considerations

### Performance

- Cache static assets.
- Reuse rendering resources.
- Avoid unnecessary scene evaluations.
- Separate editor overlays from final rendering.
- Optimize mesh deformation.
- Update only changed properties where practical.

### Data Integrity

- Validate project archives.
- Version the project format.
- Save through temporary files and safe replacement.
- Handle missing or corrupted assets gracefully.

### Security

- Restrict local runtime operations.
- Never execute arbitrary project-provided shell commands.
- Construct FFmpeg arguments safely.
- Validate imported files.

### Extensibility

The architecture should support:

- New object types
- New application modes
- New interpolation methods
- Additional rendering backends
- Additional export formats
- More advanced character systems

Modes should be modular, but the project data and object model should remain shared.

---

## 18. Final Product Definition

Softani is a multi-mode, browser-based 2D creative application.

Its initial modes separate two major workflows:

**Designer Mode:** Build visual objects and export reusable, editable object data.

**Animator Mode:** Use objects to construct scenes, create animations, control cameras, and export animated media.

Both modes operate on a shared project system, object model, and asset library.

The defining workflow is:

**Design → Export Objects → Assemble Scenes → Animate → Preview → Export Media**

The architecture should make it possible to add further creative modes without fragmenting the application into separate tools.

The first major milestone is a working Designer Mode and Animator Mode that can exchange objects and complete a basic animation-to-video workflow.