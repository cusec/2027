// Show the bear that the recap data already contains.
// This component displays its image, name and description.
// The backend picks the bear, so changing this layout does not change that choice.

import type { Character } from "../../types/recap";

// The page gives us a character. Show its image, name, and description here.
// Choosing which character belongs to the user happens elsewhere.
export function CharacterCard({ character }: { character: Character }) {
  return (
    <section className="character">
      {/*
        Read the chosen image path from the character object. The browser serves this
        local artwork.
      */}
      <div className="character-portrait">
        <img
          src={character.imagePath}
          width="200"
          height="260"
          style={{ objectFit: "contain" }}
          alt={`${character.name} bear character`}
        />
      </div>
      {/*
        Keep this bear's name and description together with its image, so details
        cannot come from a different bear.
      */}
      <div className="character-copy">
        <p className="eyebrow">Your character</p>
        <h2>{character.name}</h2>
        <p>{character.description}</p>
        <span className="character-tag">A CONFERENCE WELL EXPLORED ↗</span>
      </div>
    </section>
  );
}
