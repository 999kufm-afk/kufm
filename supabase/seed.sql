-- KU Radio: loads the content that was in site-data.json. Run AFTER schema.sql. Safe to run twice (it updates in place).

insert into public.stories (id,title,category,author,image,body,date) values ($kujson$mxohupz8mnba$kujson$,$kujson$Welcome to the new KU Radio website$kujson$,$kujson$News$kujson$,$kujson$KU Radio Team$kujson$,$kujson$$kujson$,$kujson$Listen live, read campus stories and catch up on recorded shows, all in one place.

Use the Staff login at the bottom of the page to write and publish your own stories.$kujson$,$kujson$2026-12-15T09:23:22.244Z$kujson$)
  on conflict (id) do update set title=excluded.title, category=excluded.category, author=excluded.author, image=excluded.image, body=excluded.body, date=excluded.date;
insert into public.stories (id,title,category,author,image,body,date) values ($kujson$mxok2pc3y188$kujson$,$kujson$Kenyatta University Graduates 5,992 at 60th Graduation Ceremony$kujson$,$kujson$News$kujson$,$kujson$Melton Konchella$kujson$,$kujson$https://user75771.na.imgto.link/public/20261215/a8a39d9a95a21df272446e8e-26613.avif$kujson$,$kujson$The University celebrates academic excellence, research and innovation as thousands of graduands mark a major milestone.

Kenyatta University has conferred degrees and awarded diplomas and certificates to 5,992 graduands during its 60th Graduation Ceremony, held on Friday, December 11, 2026, at the University's Graduation Square, Main Campus.

The ceremony, held under the theme “Advancing Knowledge, Research and Innovation for Sustainable Development,” celebrated the academic achievements of the December 2026 graduating class while reaffirming the University's commitment to producing graduates equipped to address contemporary societal and global challenges.

The graduating class comprised 5,195 Bachelor's degree recipients, 533 Master's degree graduates, 86 Doctor of Philosophy (PhD) graduates, 28 postgraduate diploma recipients, 123 diploma holders and 23 certificate recipients.

Speaking during the ceremony, University Chancellor Amb. Dr. Francis K. Muthaura challenged graduands to look beyond academic qualifications and apply their knowledge towards improving lives and contributing to society. He emphasised the importance of research, innovation and sustainable development in addressing emerging challenges.

Representing the Ministry of Education, Cabinet Secretary for Investments, Trade and Industry Lee Kinyanjui recognised Kenyatta University's contribution to Kenya's social and economic transformation. He challenged institutions of higher learning to prepare graduates for an evolving global economy increasingly shaped by artificial intelligence, automation, biotechnology and digital technologies.

Vice-Chancellor Prof. John Okumu urged graduates to exercise independent judgement, critically evaluate information and make evidence-based decisions. He noted that the changing world requires responsible leadership, adaptability and the ability to respond to complex challenges, including climate change and rapid technological advancement.

University Council Chairperson Prof. Clara Samiji Momanyi commended the University community for its resilience and collective efforts in strengthening the institution amid financial pressures.

Representing the alumni, Silver House Capital Chief Executive Officer Dr. Bob Ndubi encouraged the graduates to pursue their ambitions with passion, while recognising the importance of relationships, professional networks and personal development in achieving success.

Speaking on behalf of the graduating class, top-performing students Lori Makandi Mukamati and Brian Kipng'etich Koech reflected on the dedication, sacrifices and determination that had shaped their academic journeys. They acknowledged the support of their families, lecturers, mentors and the wider University community.

The 60th Graduation Ceremony marks another significant milestone in Kenyatta University's contribution to higher education, research and national development.

As the graduates join the University's growing alumni community, they are expected to carry forward the values of excellence, integrity, innovation and service as they contribute to Kenya, Africa and the world.

Congratulations to the Class of December 2026!$kujson$,$kujson$2026-12-15T10:25:33.891Z$kujson$)
  on conflict (id) do update set title=excluded.title, category=excluded.category, author=excluded.author, image=excluded.image, body=excluded.body, date=excluded.date;
insert into public.site_content (key,value) values ('settings', $kujson${"socials": {}, "live": {"title": "", "embed": "", "streams": [{"name": "KUTV News Kenya", "embed": "https://www.youtube.com/channel/UCGcB-Wl32WSoYilm-iG8gBA", "link": "https://www.youtube.com/@KUTVNewsKenya"}, {"name": "KUTV Kenya", "embed": "https://www.youtube.com/channel/UCud-qHWBJbBytc08LW59vSQ", "link": "https://www.youtube.com/@KUTVKenya"}]}}$kujson$::jsonb)
  on conflict (key) do update set value=excluded.value, updated_at=now();
insert into public.site_content (key,value) values ('slots', $kujson$[{"id": "mxohupzel98j", "title": "Damka", "host": "Uccal Selar", "days": [1, 2, 3, 4, 5], "start": "07:00", "end": "10:00", "type": "live", "showId": "", "desc": "The ultimate morning energy booster: fresh hits, trending topics, hot conversations and good vibes.", "autoRec": true}, {"id": "mxohupzeuz3w", "title": "Campus Round-up", "host": "Eve Warui and Bridgit Mwende", "days": [1, 2, 3, 4, 5], "start": "10:00", "end": "13:00", "type": "live", "showId": "", "desc": "Everything happening on and off campus: student stories and interviews, lifestyle, fashion and campus buzz.", "autoRec": true}, {"id": "mxohupzep4cu", "title": "Caribbean Mashup", "host": "Nigel", "days": [1, 2, 3, 4, 5], "start": "13:00", "end": "16:00", "type": "live", "showId": "", "desc": "Reggae and dancehall take over the airwaves: smooth riddims, island vibes and non-stop feel-good music.", "autoRec": true}, {"id": "mxohupzeyr6l", "title": "The Afterclass", "host": "Bobo Waweru and Vilginia Wairimu", "days": [1, 2, 3, 4, 5], "start": "16:00", "end": "19:00", "type": "live", "showId": "", "desc": "Wind down after lectures with laughter, music, real talk, games and juicy discussions.", "autoRec": true}]$kujson$::jsonb)
  on conflict (key) do update set value=excluded.value, updated_at=now();
insert into public.site_content (key,value) values ('team', $kujson$[{"id": "mxohupzeneun", "name": "Livingstone Mwangi", "role": "Production", "photoKey": "livingstone", "bio": "Leads the production team with a focus on seamless, high-quality broadcasts. Manages all technical aspects of the station, from live shows to recorded programmes, and trains and mentors the production team."}, {"id": "mxohupzewedx", "name": "Felix Kioko", "role": "Content and social media", "photoKey": "felix", "bio": "Also known as Deejay Flix 254. Curates music playlists, designs graphics, produces fresh audio content and manages the station's social media channels, keeping KU Radio connected with the youth."}, {"id": "mxohupzesho7", "name": "Kelvin Mutua", "role": "News", "photoKey": "kelvin", "bio": "Heads the news department, overseeing the selection, writing and editing of news stories that matter to listeners, and coordinates reporters and contributors to maintain high journalistic standards."}, {"id": "mxohupze4r2a", "name": "Melton Konchella", "role": "Digital Broadcasting Engineer", "bio": "Digital broadcasting engineer for KU Radio 99.9 FM, working on the station's online streaming and website.", "photo": "", "photoKey": "melton"}]$kujson$::jsonb)
  on conflict (key) do update set value=excluded.value, updated_at=now();
insert into public.site_content (key,value) values ('events', $kujson$[{"id": "mxohupzee8kw", "title": "Sample event: edit me in Staff login", "date": "2026-12-22", "time": "2:00 PM", "place": "Kenyatta University", "desc": "Replace this with a real event, or delete it from the Events tab."}]$kujson$::jsonb)
  on conflict (key) do update set value=excluded.value, updated_at=now();
insert into public.site_content (key,value) values ('shows','[]'::jsonb) on conflict (key) do nothing;
