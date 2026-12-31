<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/cover.png">
  <img src="assets/cover.gif" alt="Campus tools. City problems. A signal travels from an Attendr timetable through a DSABuddy leaderboard to a Wajah air-quality monitor." width="1200">
</picture>

# Saransh Verma

**Full-stack & AI engineer · NSUT ’28 (Instrumentation and Control Engineering) · VP, The Debugging Society**

I tend to work one layer below the screen. That’s where a spreadsheet becomes the next class on your phone, a contest solve becomes a rank, and a sensor reading becomes a decision someone can follow up on.

## The timetable I wanted to open

**Attendr · Student app for NSUT**

I built Attendr because I was tired of decoding the NSUT timetable. It was one big sheet for every batch, full of subject codes and electives. I wanted to open my phone and see my next class.

Friends passed the app around. When the free server tier ran out, I moved the Node.js backend to AWS. Attendr now puts attendance, timetables, the academic calendar, and notices in one place for **1,100+ students**.

[Visit Attendr ↗](https://attendr.dev)

## The second after a solve

**DSABuddy · Competitive programming platform**

You solve a problem and immediately want to know how far it moved you. I built DSABuddy’s GraphQL API and scoring engine around that moment. Harder problems are worth more, PostgreSQL stores the contest data, and a Redis sorted set keeps the standings ready to read as scores change.

It’s reached **1,000+ users** across NSUT, DTU, IIITD, and IGDTUW.

[Visit DSABuddy ↗](https://dsabuddy.xyz) · [Browse the source ↗](https://github.com/Saransh240705/dsabuddy)

## What happens after the work order closes?

**Wajah · WeMakeDevs × AWS Environmental Hacks**

I built Wajah with Bhoomi Gupta to explore what happens after a pollution spike in Delhi. Bhoomi built the interface. I worked on the data pipeline, the diagnosis engine, and the check at the end.

The prototype uses sensor readings, weather, and satellite fire data to suggest a likely cause and route a response. Once the work order closes, it compares the fresh readings with an estimate of what the air would have been like without the intervention.

![Wajah’s feedback loop. Detect a spike, diagnose the likely cause, route the action, then measure the effect with fresh sensor readings.](assets/wajah-loop.png)

[Explore Wajah on GitHub ↗](https://github.com/Saransh240705/Wajah)

## More projects

- **PrepStack AI** turns PDFs, Word docs, and images into printable question papers and separate answer keys. Gemini runs behind a BullMQ queue so generation can retry if the API hiccups. [Source ↗](https://github.com/Saransh240705/PrepStack)
- **Epsilon** checks how closely an Adobe Express design follows a brand kit. Grand finalist at the Adobe Express Add-on Enterprise Hackathon. [Source ↗](https://github.com/Saransh240705/Epsilon)
- **SafenGo** uses geofenced zones and live alerts to help travelers recognize when they’ve entered a risk area. Smart India Hackathon 2025 semifinalist. [Source ↗](https://github.com/Saransh240705/SafenGo)

---

[Portfolio ↗](https://www.saranshh.xyz/) · [LinkedIn ↗](https://www.linkedin.com/in/saransh-verma-dev/) · [Email](mailto:vsaransh6@gmail.com)
