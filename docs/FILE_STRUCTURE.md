starts inside src/


src/
- ui
  - name.vue
- utils
  - name.util.ts
- funcs/
  - name.fun.ts
- comps
  - all the templates or common components goes there.
- app
  - designer/
    - all the designer mode things
  - animator/
    - all the animator mode things
- styles.css: global tailwind css variables declerations
- App.vue - main app
- main.ts

only tailwind, almost zero raw css.

comps don't use utils. they jsut represent visible components.

comps onyl use functions

distinctin is that the functins are ui related, while utilities are functionality related, like import/export/render etc...while any animation, dates, days representation or transformation functions in functions.

utilities cna use functions.

the core app uses utilities and comps.

related files would be grouped into folders as categories under utilities or functions or comps. (not ui)
